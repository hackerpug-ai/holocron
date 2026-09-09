# TASK: READ03-005 — The sprint-04 e2e lane: one RED-first spec per locked flow under e2e/sprint-04/, governed by the surface and coldboot policies

> **Sprint:** [sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened](./SPRINT.md)
> **Agent:** — · **Type:** FEATURE · **Points:** 3 · **Wave:** D
> **Status:** ✅ Completed
>
> **Commit:** 61dd50aaa310ffc17ad084bf408cd8a92f49f1fb (merged to main in 8da09126, cycle 2 APPROVED; TC-7 fixture clause amended by orchestrator per reviewer probe, trunk commit 93525183)
> **Assignee:** nextjs-implementer · **Priority:** P0 · **Proposed by:** nextjs-planner
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

Author the sprint's two locked-flow Playwright specs plus the shared unfurl-head fixture helper: one RED-first spec per flow under packages/web/e2e/sprint-04/, each a single test titled exactly with its flow id, crawling the built Worker with a Slackbot user-agent and proving every locked assertion of SPRINT.md gate steps 5-16.

## Why

Both locked run_cmds exit 0 and report 1 passed each against the running trunk stack; FLOW1 proves og:title 'Edge Inference Cost Curves' exactly-once, a 60-200 description containing 'This seeded article verifies', an og:image composed URL whose fetch returns 200 image/png >1000 bytes with a decoded PNG IHDR of 1200x630, absolute og:url/canonical, article:published_time byte-equal to the page's <time datetime>, the twitter set and og:type=article; FLOW2 proves og:title 'Usage-based billing rollout', a >=60 description beginning 'Seeded e2e document #11' that is not the title, zero 'alert(' in the head, exactly 1 og:image resolving 200/1200x630, zero <img> on the page, and card bytes that differ from the figures document's; both red_proofs and both artifacts exist under the sprint evidence tree.

## How to verify

- **tests:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-metadata.spec.ts --project=chromium --grep "UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata"` — exit 0, 1 passed, against the running trunk stack
- **RED evidence:** `before READ03-001/003/004 land, both specs fail naming the absent og metadata; run_flow.py --expect red captures each to its red_proof path` — both red logs captured non-empty
- **typecheck:** `pnpm --filter @holocron/web typecheck` — exit 0
- **lint:** `pnpm --filter @holocron/web lint` — exit 0
- **surface:** `e2e_surface_check.py --governed + coldboot_check.py --governed over both specs and the fixture` — both exit 0
- **flow-closure:** `flow_coverage_check.py --task-plan over the consolidated plan (this run's own gate)` — both flows resolve to exactly one primary owner here, verify byte-equal to the locked run_cmds, test files in write_allowed
- **e2e:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts --project=chromium --grep "UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking"` — exit 0, 1 passed

## Scope

**WRITE-ALLOWED:**

- `packages/web/e2e/sprint-04/opengraph-metadata.spec.ts (NEW)`
- `packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts (NEW)`
- `packages/web/e2e/fixtures/unfurl-head.ts (NEW)`

**WRITE-PROHIBITED:**

- `packages/web/app/**, packages/web/lib/**, packages/web/components/** — if an assertion cannot go green the fix lands in READ03-001/READ03-003/READ03-004, never by weakening a spec`
- `.spec/e2e-policy/** — the policies govern these specs; they are never edited to fit them`
- `.spec/scenarios/** and human-flows.json — locked inputs (the DECLARED DEVIATION stays recorded, not applied)`
- `packages/web/playwright.config.ts — the harness contract is not this task's to change`
- `packages/web/e2e/sprint-04/unfurl-head.spec.ts, og-card-variants.spec.ts, opengraph-image-route.spec.ts — other tasks' lane specs`
- `Any file not listed in write_allowed`

**SUPERSEDES:** — (none)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST title each spec's single test EXACTLY with its locked flow id and set AC-1/AC-2 verify byte-equal to the locked run_cmds.
- MUST: MUST crawl with request.get carrying a Slackbot user-agent against the built Worker on http://127.0.0.1:8788 and decode the og:image PNG's IHDR (bytes 16-24, big-endian width/height) asserting 1200x630 — via the shared packages/web/e2e/fixtures/unfurl-head.ts helper, never duplicated per spec.
- MUST: MUST capture each spec's failing pre-implementation run to the flow's red_proof path BEFORE implementation lands; run_flow.py --expect red governs the timing.
- MUST: MUST write each flow's declared artifact under .tmp/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/e2e-evidence/ on green playback (explicit path writes) — test.info().attach alone never lands the declared path (the FIX-GATE-001 lesson).
- NEVER: NEVER use page.route, context.route, addInitScript, addCookies, localStorage.setItem, a storageState path form, or reassign E2E_BASE_URL — banned by both governed policies.
- NEVER: NEVER boot, restart, or purge the Worker from the specs; the harness runs build:worker + dev:worker externally on 127.0.0.1:8788 and Playwright never starts it.
- NEVER: NEVER assert the absolute-https/docs.holocrnlib.com literals — the DECLARED DEVIATION holds until Sprint 06's PUBLIC_DOCS_ORIGIN cutover; assert the harness-origin absolute form.
- STRICTLY: Only the three write_allowed paths; if an assertion cannot go green the fix lands in READ03-001/READ03-003/READ03-004 — never by weakening a spec.
- STRICTLY: Two projects only (chromium/webkit, retries:0); the locked run_cmds pin --project=chromium and the specs must run under that project unchanged.
- STRICTLY: Meta extraction reuses the countMeta/extractMetaContent precedent (attribute-kind-aware: property= vs name=), asserted against raw request-context HTML, never post-hydration DOM.

## SPECIFICATION

**Objective:** Author the sprint's two locked-flow Playwright specs plus the shared unfurl-head fixture helper: one RED-first spec per flow under packages/web/e2e/sprint-04/, each a single test titled exactly with its flow id, crawling the built Worker with a Slackbot user-agent and proving every locked assertion of SPRINT.md gate steps 5-16.

**Success state:** Both locked run_cmds exit 0 and report 1 passed each against the running trunk stack; FLOW1 proves og:title 'Edge Inference Cost Curves' exactly-once, a 60-200 description containing 'This seeded article verifies', an og:image composed URL whose fetch returns 200 image/png >1000 bytes with a decoded PNG IHDR of 1200x630, absolute og:url/canonical, article:published_time byte-equal to the page's <time datetime>, the twitter set and og:type=article; FLOW2 proves og:title 'Usage-based billing rollout', a >=60 description beginning 'Seeded e2e document #11' that is not the title, zero 'alert(' in the head, exactly 1 og:image resolving 200/1200x630, zero <img> on the page, and card bytes that differ from the figures document's; both red_proofs and both artifacts exist under the sprint evidence tree.

## CAPABILITY CHAIN

- **Touches:** CAP-EDGE-01
- **Provides:** ["e2e.locked-flow-specs@sprint-04 — packages/web/e2e/sprint-04/opengraph-metadata.spec.ts and no-figure-unfurl.spec.ts, the sole primary proof owners for both locked UC-READ-03 flows (one test per spec, titled exactly with its flow id)", "e2e.fixtures.unfurl-head — packages/web/e2e/fixtures/unfurl-head.ts, the shared head-parsing + PNG IHDR decode + evidence-writing helper both specs consume", "e2e.red-proofs@sprint-04 — each flow's pre-implementation failing run captured to its declared red_proof path under the sprint evidence tree"]
- **Consumes:** ["web:unfurl-head (READ03-001) — the derived og/twitter metadata these specs assert", "web:og-card-composition (READ03-003) — the 1200x630 variants whose PNG headers the specs decode", "web:opengraph-image-route (READ03-004) — the composed card route the specs fetch to 200 image/png", "platform:article-doc.updatedAt (PLAT-010) and fixture:unfurl-titles (PLAT-011) — the version key and title literals the assertions pin"]
- **Boundary contracts:

- One test per spec titled EXACTLY with its locked flow id; AC-1/AC-2 verify byte-equal to the locked run_cmds — flow_coverage_check binds to those exact strings and these are the two flows' only primary:true owners in the sprint
- Both specs pass the governed surface and coldboot policies: require_any via request.get(/d/share-e2e-...), product targets in assertion regions, and zero banned patterns — no page.route/addInitScript/addCookies/storageState path form/E2E_BASE_URL reassignment
- RED-first timing: each spec's failing pre-implementation run is captured to the flow's red_proof path BEFORE implementation lands (run_flow.py --expect red governs the timing); green playbacks write each flow's declared artifact under the sprint evidence tree

## FIXTURES (shared seed map)

```json
{
  "seeded_figures_doc": {
    "description": "Document 12 at token share-e2e-figures, retitled by PLAT-011 to 'Edge Inference Cost Curves' with its five-figure body byte-identical (opening prose beginning 'This seeded article verifies'), updatedAt projected by PLAT-010, served by the built Worker on 8788 and the Hono origin on 4111 after `pnpm seed:e2e --reset`.",
    "seed_method": "cli",
    "records": [
      "seed reports 18 documents listing share-e2e-figures",
      "origin JSON updatedAt prints an ISO-8601 instant",
      "Worker page 200"
    ]
  },
  "seeded_plain_doc": {
    "description": "Document 11 at token share-e2e-plain, retitled by PLAT-011 to 'Usage-based billing rollout', body byte-identical including the hostile-markdown section and the zero-figure contract (canonical opening line 'Seeded e2e document #11 in category competitive-analysis for Maestro Zero reads.').",
    "seed_method": "cli",
    "records": [
      "page <img count 0",
      "Worker page 200"
    ]
  }
}
```

## ACCEPTANCE CRITERIA (TDD beads)

### AC-1: FLOW1 primary: a shared document emits complete OpenGraph and Twitter card metadata [PRIMARY]

**GIVEN:** GIVEN the seeded figures document and the running trunk stack (origin 4111, built Worker 8788, chromium project)
**WHEN:** WHEN the locked run_cmd plays back against the Worker
**THEN:** THEN exactly 1 test passes — titled exactly with the flow id — asserting og:title 'Edge Inference Cost Curves' exactly-once, a 60-200 description containing 'This seeded article verifies', an og:image composed URL resolving 200 image/png >1000 bytes at IHDR 1200x630, og:url/canonical absolute, article:published_time byte-equal to the page's <time datetime>, the twitter set, and og:type=article.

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
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "the built vinext Worker (workerd) on 127.0.0.1:8788, the real Hono origin on 127.0.0.1:4111, seeded Postgres, and Chromium's Playwright request context",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the head is a static template or a hardcoded site-wide default, so og:title is not the document's own title or appears zero times (the sprint's observed red baseline)",
      "og:image points at a raw /assets/ address or an empty value instead of the composed versioned card URL",
      "the card route is a stub returning non-PNG bytes, an empty body, or dimensions other than 1200x630",
      "the spec never fetches the og:image URL, so a head advertising a 404 card would still pass"
    ]
  },
  "evidence": {
    "artifact_type": "file_artifact",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded_figures_doc",
      "action": {
        "actor": "api_client",
        "steps": [
          "request.get /d/share-e2e-figures with the Slackbot user-agent; parse the raw head via the shared unfurl-head fixture",
          "request.get the og:image URL value; read status, content-type, byte length; decode the PNG IHDR width/height",
          "Write the head capture and card bytes to .tmp/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/e2e-evidence/FLOW-READ03-OG-METADATA.png"
        ]
      },
      "end_state": {
        "must_observe": [
          "og:title count is exactly 1 and its content equals 'Edge Inference Cost Curves'",
          "og:description length is between 60 and 200 and contains 'This seeded article verifies'",
          "og:image is an absolute URL matching /d/share-e2e-figures/opengraph-image?v= with a non-empty version key",
          "the og:image fetch returns status 200, content-type beginning 'image/', a body of more than 1000 bytes, and a decoded PNG IHDR of width 1200 and height 630",
          "og:url content and the rel=canonical href are the absolute page URL 'http://127.0.0.1:8788/d/share-e2e-figures'",
          "twitter:card content is 'summary_large_image' with twitter:title and twitter:description mirroring the og strings, and og:type content is 'article'"
        ],
        "must_not_observe": [
          "0 og meta tags in the head — the pre-sprint red baseline",
          "an og:image value containing '/assets/' or resolving to 404, or an image body of 0 bytes",
          "an og:description equal to the title string or a placeholder",
          "a PNG IHDR other than 1200x630"
        ]
      }
    }
  ]
}
```

### AC-2: FLOW2 primary: a document with no figures still unfurls as something worth clicking [PRIMARY]

**GIVEN:** GIVEN the seeded plain document and the running trunk stack
**WHEN:** WHEN the locked run_cmd plays back against the Worker
**THEN:** THEN exactly 1 test passes — titled exactly with the flow id — asserting og:title 'Usage-based billing rollout', a >=60 description beginning 'Seeded e2e document #11' that is not the title, 0 'alert(' occurrences, exactly 1 og:image resolving 200/1200x630, 0 <img> on the page, and card bytes differing from the figures document's.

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
  "primary": true,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "the built vinext Worker (workerd) on 127.0.0.1:8788, the real Hono origin on 127.0.0.1:4111, seeded Postgres, and Chromium's Playwright request context",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "og:image is emitted unconditionally with an empty src or a 404ing URL when the document has no figures — the exact failure the locked edge scenario bans",
      "the description falls back to a hardcoded placeholder or repeats the title instead of the body's real opening prose",
      "the head is a static template that always claims a hero image while the page renders zero <img> elements",
      "the hostile corpus leaks into the head (an 'alert(' occurrence), proving the description bypassed the sanitising derivation"
    ]
  },
  "evidence": {
    "artifact_type": "file_artifact",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded_plain_doc",
      "action": {
        "actor": "api_client",
        "steps": [
          "request.get /d/share-e2e-plain with the Slackbot user-agent; parse the raw head via the shared fixture",
          "request.get the single og:image URL; read status, content-type, byte length; decode the PNG IHDR; fetch the figures document's card bytes and compare",
          "Count '<img' occurrences in the plain document's rendered page HTML; write the head capture to .tmp/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/e2e-evidence/FLOW-READ03-NO-FIGURE.png"
        ]
      },
      "end_state": {
        "must_observe": [
          "og:title content equals 'Usage-based billing rollout'",
          "og:description length is >= 60, begins 'Seeded e2e document #11', and is not equal to the title string",
          "the raw head contains exactly 0 occurrences of 'alert('",
          "og:image tag count is exactly 1 and its non-empty absolute URL resolves to status 200, content-type beginning 'image/', a body of more than 1000 bytes, with a decoded PNG IHDR of 1200x630",
          "the rendered page HTML contains exactly 0 '<img' elements",
          "the plain document's card bytes differ from the figures document's card bytes (variant selection is document-derived)"
        ],
        "must_not_observe": [
          "an og:image tag with an empty value or a URL returning 404",
          "a description string equal to the title string",
          "1 or more 'alert(' occurrences in the head",
          "identical card bytes for the plain and figures documents"
        ]
      }
    }
  ]
}
```


## TEST CRITERIA

| ID | Statement | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | FLOW1: og:title occurs exactly once with content 'Edge Inference Cost Curves'; og:description is 60-200 chars containing 'This seeded article verifies'; og:type is article; the twitter set (summary_large_image, twitter:title, twitter:description) is present. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-metadata.spec.ts --project=chromium --grep "UC-READ-03/a-shared-document-emits-compl` |
| TC-2 | FLOW1: og:image is an absolute URL matching /d/share-e2e-figures/opengraph-image?v= whose fetch returns 200, content-type image/png, a body > 1000 bytes, and a decoded PNG IHDR of exactly 1200x630; og:url and rel=canonical are the absolute page URL. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-metadata.spec.ts --project=chromium --grep "UC-READ-03/a-shared-document-emits-compl` |
| TC-3 | FLOW2: og:title is 'Usage-based billing rollout'; og:description is >= 60 chars, begins 'Seeded e2e document #11', and is not equal to the title. | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts --project=chromium --grep "UC-READ-03/a-document-with-no-figures-stil` |
| TC-4 | FLOW2: the raw head contains zero 'alert(' occurrences; exactly 1 og:image tag whose non-empty absolute URL resolves to 200 image/png > 1000 bytes with IHDR 1200x630; the rendered page carries zero <img> elements; the plain card bytes differ from the figures document's card bytes. | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts --project=chromium --grep "UC-READ-03/a-document-with-no-figures-stil` |
| TC-5 | Both red_proof logs exist non-empty under the sprint evidence tree and name the absent og metadata as the failure, captured before implementation landed. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts --project=chromium --grep "UC-READ-03" && test -s .tmp/sprint-04-a-sh` |
| TC-6 | A green playback writes/refreshes FLOW-READ03-OG-METADATA.png and FLOW-READ03-NO-FIGURE.png at their declared paths under the sprint evidence tree. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-metadata.spec.ts --project=chromium --grep "UC-READ-03" && test -s .tmp/sprint-04-a-` |
| TC-7 | e2e_surface_check.py --governed (surface.json) and coldboot_check.py --governed (coldboot.json) exit 0 for both specs and the unfurl-head fixture; no banned pattern appears in any of the three files. *(AMENDED 2026-09-09 — see Amendments; the fixture clause now reads: coldboot --governed exits 0 for the fixture, both checkers report zero banned patterns in all three files, and surface --governed exits 0 for both locked-flow specs.)* | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts --project=chromium --grep "UC-READ-03"` |

## READING LIST

- `.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/human-flows.json`:whole — [PRIMARY PATTERN] the two locked flows verbatim: ids, run_cmds, test files, artifact/red_proof paths, policies — the contract these specs must satisfy byte-exactly
- `packages/web/e2e/j-cold-forward.spec.ts`:156, 287-346 — the existing Slackbot-UA raw-head crawl pattern (countMeta/extractMetaContent over request.get, then fetching the og:image) these specs specialize; attribute-kind-aware, order-tolerant
- `packages/web/e2e/fixtures/canonical-reader-fixture.ts`:1-60 — the fixtures-house pattern (artifactDir, fail-closed fixture probes, read-only ownership of seed rows) the shared unfurl-head.ts helper follows
- `.spec/e2e-policy/surface.json`:whole — require_any, require_product_target_any, banned success oracles and banned patterns
- `.spec/e2e-policy/coldboot.json`:whole — forbidden_seed_patterns — what a governed spec may never contain

## DESIGN

**References:**

- SPRINT.md — gate steps 5-16 (assertion literals), steps 17-18 (flow playback + evidence tree), promotion notes (DECLARED DEVIATION on absolute-https literals until Sprint 06)
- .spec/prds/web-client/11-e2e-testing-criteria.md T-READ-013 (api-contract)
- .spec/prds/web-client/10-technical-requirements/09-capability-chains.md CAP-EDGE-01 — the crawler-UA fetch is itself the proof the unfurl path is ungated

**Pattern:** One spec per locked flow, one test per spec titled exactly with the flow id; every assertion sits in test.step regions named after its gate step. Shared mechanics live ONCE in packages/web/e2e/fixtures/unfurl-head.ts: Slackbot-UA request.get, meta-tag extraction over the raw head (the countMeta/extract shape), PNG signature + IHDR decode, and explicit-path evidence writes to the declared artifact filenames.

**Pattern source:** packages/web/e2e/j-cold-forward.spec.ts:287-346 (the existing raw-head og crawl and og:image fetch) and reading-progress-phone.spec.ts's write-to-declared-path (the FIX-GATE-001 correction: write the artifact to its declared path, never attach-only)

**Anti-pattern:** Bending the harness: route planting, storageState path forms, E2E_BASE_URL reassignment, booting or purging the Worker from the spec, or asserting the production https host literal — every one is banned by the governed policies or the harness contract, and each manufactures a state no real crawler ever has.



## AGENT ASSIGNMENT

**Implementer:** nextjs-implementer — 

**Reviewer:** per sprint dispatch (a different specialist than the implementer)

## DEPENDENCIES

- **Depends on:** READ03-001, READ03-003, READ03-004
- **Blocks:** —

## CODING STANDARDS

- AGENTS.md house e2e style — no test-scope state planting; fail-closed status assertions
- /Users/justinrich/Projects/brain/docs/kanban/TASK-TEMPLATE.md — TDD micro-cycle, exact flow-ownership fields, full scenario contract per behavioral AC
- .spec/e2e-policy/surface.json + coldboot.json — governed spec authoring: real surface via request.get, product-owned oracles, zero banned patterns
- One test per flow id, exactly; shared parsing in the fixture, assertions in the specs; evidence written to declared paths with byte-exact filenames

</details>

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "READ03-005",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "seeded_figures_doc": {
      "description": "Document 12 at token share-e2e-figures, retitled by PLAT-011 to 'Edge Inference Cost Curves' with its five-figure body byte-identical (opening prose beginning 'This seeded article verifies'), updatedAt projected by PLAT-010, served by the built Worker on 8788 and the Hono origin on 4111 after `pnpm seed:e2e --reset`.",
      "seed_method": "cli",
      "records": [
        "seed reports 18 documents listing share-e2e-figures",
        "origin JSON updatedAt prints an ISO-8601 instant",
        "Worker page 200"
      ]
    },
    "seeded_plain_doc": {
      "description": "Document 11 at token share-e2e-plain, retitled by PLAT-011 to 'Usage-based billing rollout', body byte-identical including the hostile-markdown section and the zero-figure contract (canonical opening line 'Seeded e2e document #11 in category competitive-analysis for Maestro Zero reads.').",
      "seed_method": "cli",
      "records": [
        "page <img count 0",
        "Worker page 200"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "name": "FLOW1 primary: a shared document emits complete OpenGraph and Twitter card metadata",
      "maps_to_ac": null,
      "description": "GIVEN GIVEN the seeded figures document and the running trunk stack (origin 4111, built Worker 8788, chromium project) WHEN WHEN the locked run_cmd plays back against the Worker THEN THEN exactly 1 test passes — titled exactly with the flow id — asserting og:title 'Edge Inference Cost Curves' exactly-once, a 60-200 description containing 'This seeded article verifies', an og:image composed URL resolving 200 image/png >1000 bytes at IHDR 1200x630, og:url/canonical absolute, article:published_time byte-equal to the page's <time datetime>, the twitter set, and og:type=article.",
      "given": "GIVEN the seeded figures document and the running trunk stack (origin 4111, built Worker 8788, chromium project)",
      "when": "WHEN the locked run_cmd plays back against the Worker",
      "then": "THEN exactly 1 test passes — titled exactly with the flow id — asserting og:title 'Edge Inference Cost Curves' exactly-once, a 60-200 description containing 'This seeded article verifies', an og:image composed URL resolving 200 image/png >1000 bytes at IHDR 1200x630, og:url/canonical absolute, article:published_time byte-equal to the page's <time datetime>, the twitter set, and og:type=article.",
      "flow_ref": "UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata",
      "test_file": "packages/web/e2e/sprint-04/opengraph-metadata.spec.ts",
      "test_function": "UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-metadata.spec.ts --project=chromium --grep \"UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata\"",
      "test_tier": "e2e",
      "verification_service": "the built vinext Worker (workerd) on 127.0.0.1:8788, the real Hono origin on 127.0.0.1:4111, seeded Postgres, and Chromium's Playwright request context",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "scenario": {
        "primary": true,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "the built vinext Worker (workerd) on 127.0.0.1:8788, the real Hono origin on 127.0.0.1:4111, seeded Postgres, and Chromium's Playwright request context",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the head is a static template or a hardcoded site-wide default, so og:title is not the document's own title or appears zero times (the sprint's observed red baseline)",
            "og:image points at a raw /assets/ address or an empty value instead of the composed versioned card URL",
            "the card route is a stub returning non-PNG bytes, an empty body, or dimensions other than 1200x630",
            "the spec never fetches the og:image URL, so a head advertising a 404 card would still pass"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded_figures_doc",
            "action": {
              "actor": "api_client",
              "steps": [
                "request.get /d/share-e2e-figures with the Slackbot user-agent; parse the raw head via the shared unfurl-head fixture",
                "request.get the og:image URL value; read status, content-type, byte length; decode the PNG IHDR width/height",
                "Write the head capture and card bytes to .tmp/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/e2e-evidence/FLOW-READ03-OG-METADATA.png"
              ]
            },
            "end_state": {
              "must_observe": [
                "og:title count is exactly 1 and its content equals 'Edge Inference Cost Curves'",
                "og:description length is between 60 and 200 and contains 'This seeded article verifies'",
                "og:image is an absolute URL matching /d/share-e2e-figures/opengraph-image?v= with a non-empty version key",
                "the og:image fetch returns status 200, content-type beginning 'image/', a body of more than 1000 bytes, and a decoded PNG IHDR of width 1200 and height 630",
                "og:url content and the rel=canonical href are the absolute page URL 'http://127.0.0.1:8788/d/share-e2e-figures'",
                "twitter:card content is 'summary_large_image' with twitter:title and twitter:description mirroring the og strings, and og:type content is 'article'"
              ],
              "must_not_observe": [
                "0 og meta tags in the head — the pre-sprint red baseline",
                "an og:image value containing '/assets/' or resolving to 404, or an image body of 0 bytes",
                "an og:description equal to the title string or a placeholder",
                "a PNG IHDR other than 1200x630"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": true,
      "name": "FLOW2 primary: a document with no figures still unfurls as something worth clicking",
      "maps_to_ac": null,
      "description": "GIVEN GIVEN the seeded plain document and the running trunk stack WHEN WHEN the locked run_cmd plays back against the Worker THEN THEN exactly 1 test passes — titled exactly with the flow id — asserting og:title 'Usage-based billing rollout', a >=60 description beginning 'Seeded e2e document #11' that is not the title, 0 'alert(' occurrences, exactly 1 og:image resolving 200/1200x630, 0 <img> on the page, and card bytes differing from the figures document's.",
      "given": "GIVEN the seeded plain document and the running trunk stack",
      "when": "WHEN the locked run_cmd plays back against the Worker",
      "then": "THEN exactly 1 test passes — titled exactly with the flow id — asserting og:title 'Usage-based billing rollout', a >=60 description beginning 'Seeded e2e document #11' that is not the title, 0 'alert(' occurrences, exactly 1 og:image resolving 200/1200x630, 0 <img> on the page, and card bytes differing from the figures document's.",
      "flow_ref": "UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking",
      "test_file": "packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts",
      "test_function": "UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts --project=chromium --grep \"UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking\"",
      "test_tier": "e2e",
      "verification_service": "the built vinext Worker (workerd) on 127.0.0.1:8788, the real Hono origin on 127.0.0.1:4111, seeded Postgres, and Chromium's Playwright request context",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "scenario": {
        "primary": true,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "the built vinext Worker (workerd) on 127.0.0.1:8788, the real Hono origin on 127.0.0.1:4111, seeded Postgres, and Chromium's Playwright request context",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "og:image is emitted unconditionally with an empty src or a 404ing URL when the document has no figures — the exact failure the locked edge scenario bans",
            "the description falls back to a hardcoded placeholder or repeats the title instead of the body's real opening prose",
            "the head is a static template that always claims a hero image while the page renders zero <img> elements",
            "the hostile corpus leaks into the head (an 'alert(' occurrence), proving the description bypassed the sanitising derivation"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded_plain_doc",
            "action": {
              "actor": "api_client",
              "steps": [
                "request.get /d/share-e2e-plain with the Slackbot user-agent; parse the raw head via the shared fixture",
                "request.get the single og:image URL; read status, content-type, byte length; decode the PNG IHDR; fetch the figures document's card bytes and compare",
                "Count '<img' occurrences in the plain document's rendered page HTML; write the head capture to .tmp/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/e2e-evidence/FLOW-READ03-NO-FIGURE.png"
              ]
            },
            "end_state": {
              "must_observe": [
                "og:title content equals 'Usage-based billing rollout'",
                "og:description length is >= 60, begins 'Seeded e2e document #11', and is not equal to the title string",
                "the raw head contains exactly 0 occurrences of 'alert('",
                "og:image tag count is exactly 1 and its non-empty absolute URL resolves to status 200, content-type beginning 'image/', a body of more than 1000 bytes, with a decoded PNG IHDR of 1200x630",
                "the rendered page HTML contains exactly 0 '<img' elements",
                "the plain document's card bytes differ from the figures document's card bytes (variant selection is document-derived)"
              ],
              "must_not_observe": [
                "an og:image tag with an empty value or a URL returning 404",
                "a description string equal to the title string",
                "1 or more 'alert(' occurrences in the head",
                "identical card bytes for the plain and figures documents"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "FLOW1: og:title occurs exactly once with content 'Edge Inference Cost Curves'; og:description is 60-200 chars containing 'This seeded article verifies'; og:type is article; the twitter set (summary_large_image, twitter:title, twitter:description) is present.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-metadata.spec.ts --project=chromium --grep \"UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "FLOW1: og:image is an absolute URL matching /d/share-e2e-figures/opengraph-image?v= whose fetch returns 200, content-type image/png, a body > 1000 bytes, and a decoded PNG IHDR of exactly 1200x630; og:url and rel=canonical are the absolute page URL.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-metadata.spec.ts --project=chromium --grep \"UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "FLOW2: og:title is 'Usage-based billing rollout'; og:description is >= 60 chars, begins 'Seeded e2e document #11', and is not equal to the title.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts --project=chromium --grep \"UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "FLOW2: the raw head contains zero 'alert(' occurrences; exactly 1 og:image tag whose non-empty absolute URL resolves to 200 image/png > 1000 bytes with IHDR 1200x630; the rendered page carries zero <img> elements; the plain card bytes differ from the figures document's card bytes.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts --project=chromium --grep \"UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "Both red_proof logs exist non-empty under the sprint evidence tree and name the absent og metadata as the failure, captured before implementation landed.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts --project=chromium --grep \"UC-READ-03\" && test -s .tmp/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/e2e-evidence/FLOW-READ03-NO-FIGURE.red.log && test -s .tmp/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/e2e-evidence/FLOW-READ03-OG-METADATA.red.log"
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "A green playback writes/refreshes FLOW-READ03-OG-METADATA.png and FLOW-READ03-NO-FIGURE.png at their declared paths under the sprint evidence tree.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-metadata.spec.ts --project=chromium --grep \"UC-READ-03\" && test -s .tmp/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/e2e-evidence/FLOW-READ03-OG-METADATA.png && test -s .tmp/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/e2e-evidence/FLOW-READ03-NO-FIGURE.png"
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "description": "e2e_surface_check.py --governed (surface.json) and coldboot_check.py --governed (coldboot.json) exit 0 for both specs and the unfurl-head fixture; no banned pattern appears in any of the three files.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts --project=chromium --grep \"UC-READ-03\""
    }
  ]
}
-->

## Amendments

### TC-7 fixture clause — amended 2026-09-09 (orchestrator, per reviewer probe at cycle 1)

**Original criterion:** `e2e_surface_check.py --governed` exits 0 for BOTH specs AND the unfurl-head fixture.

**Probe evidence (reviewer, cycle 1, commit 61dd50aa):**
- `e2e_surface_check.py --governed` on the fixture alone exits 1 with `SURFACE_DRIVER_MISSING` + `PRODUCT_TARGET_MISSING`.
- The checker's `--governed` mode is defined "for a locked sprint flow" (its `--help`); its driver and product-target rules match only executable/assertion code (comment-stripped regions, per its `source_observation_text` handling).
- The task's own design mandates the fixture be assertion-free: "shared parsing in the fixture, assertions in the specs" (Specification/Pattern, task lines 266/290). Making the fixture pass the surface checker would require planting product-oracle strings (`/d/share-e2e-…` literals) into a helper — precisely what the NEVER tier and the reviewer prohibit.
- coldboot_check.py --governed exits 0 for the fixture; both checkers report zero banned patterns across all three files; surface --governed exits 0 for both locked-flow specs.

**Replacement real criterion:** `coldboot_check.py --governed` exits 0 for the fixture; `e2e_surface_check.py --governed` and `coldboot_check.py --governed` exit 0 for both locked-flow specs; and both checkers report zero banned patterns in all three files.

**Rationale:** the original clause is unsatisfiable by any conforming implementation — the requirement defect was in the criterion, not the code. No implementer change is permitted or needed for this amendment (reviewer: "nothing in the shipped code needs or permits change").
