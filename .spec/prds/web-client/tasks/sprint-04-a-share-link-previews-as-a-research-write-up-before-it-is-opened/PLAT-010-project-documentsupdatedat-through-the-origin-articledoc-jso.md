# TASK: PLAT-010 — Project documents.updated_at through the origin ArticleDoc JSON, articleHtml() byte-frozen

> **Sprint:** [sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened](./SPRINT.md)
> **Agent:** — · **Type:** INFRA · **Points:** 1 · **Wave:** A
> **Status:** ✅ Completed
> **Commit:** ba742cc7c2dce5c166eba8187ee5095c6b009c36 · **Priority:** P1 · **Assignee:** mastra-implementer · **Proposed by:** mastra-planner
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no

## What this does

Close the platform seam the unfurl card depends on: the origin's public ArticleDoc JSON grows an updatedAt instant — the PRD's 'cached immutably keyed on token + updatedAt' is unimplementable without it — while the incumbent HTML branch stays byte-frozen at the sprint-29 comparator.

## Why

curl -s -H 'Accept: application/json' http://127.0.0.1:4111/article/share-e2e-figures | jq -r '.updatedAt // "MISSING"' prints an ISO-8601 instant beginning 20 (today it prints MISSING); the frozen comparator still renders at exactly 4026 bytes / the committed sha256; the extended projection test's key pin covers eight keys; hono-app.ts, the sprint29 fixture and every PLAT-006/PLAT-009 assertion are untouched.

## How to verify

- **tests:** `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts` — 0 failed, 0 skipped — PLAT-006, both PLAT-009 blocks and the new PLAT-010 block all execute
- **fixture-untouched:** `git status --porcelain packages/platform/tests/fixtures/sprint29/` — no output
- **typecheck:** `pnpm --filter platform typecheck` — exit 0
- **lint:** `pnpm lint` — exit 0
- **live-smoke:** `curl -s -H 'Accept: application/json' http://127.0.0.1:4111/article/share-e2e-figures | jq -r '.updatedAt // "MISSING"' && curl -s http://127.0.0.1:4111/article/e2e-share-token-00000000-0000-4000-8000-000000000001 | wc -c` — an ISO instant beginning 20, then exactly 4026

## Scope

**WRITE-ALLOWED:**

- `packages/platform/src/http/article.ts (MODIFY)`
- `packages/platform/tests/integration/service/article-provenance-projection.test.ts (MODIFY)`

**WRITE-PROHIBITED:**

- `packages/platform/tests/fixtures/sprint29/**`
- `packages/platform/src/http/hono-app.ts`
- `packages/web/**`
- `packages/platform/src/db/seed-e2e.ts (PLAT-011's this wave)`
- `Any file not listed in write_allowed`

**SUPERSEDES:** `packages/platform/tests/integration/service/article-provenance-projection.test.ts`

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST source the row's updated_at from an aliased SQL expression over columns that exist — GREATEST(created_at, COALESCE(published_at, created_at)) AS updated_at. VERIFIED: the committed documents table has NO updated_at column (meta/0000_snapshot.json:866-961 ends at created_at; 0024 adds published_at only; src/db/schema/documents.ts:31-64). A bare SELECT updated_at 42703-fails EVERY /article request. Record this ruling in a code comment at the SELECT.
- MUST: MUST map it through articleDocFromRow with the exact publishedAt tail grammar — updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : undefined — and extend ArticleDoc with updatedAt?: string (article.ts:86-94).
- NEVER: NEVER regenerate, edit or soften packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json; articleHtml's render of the frozen comparator must remain exactly 4026 bytes with the committed sha256, asserted against the committed baseline file, never a hardcoded literal. If the bytes move, the edit is wrong — the fixture is not.
- NEVER: NEVER render, read or reference updatedAt inside articleHtml — the template body does not change by one byte.
- NEVER: NEVER touch hono-app.ts (selectPublicArticle already carries the projection, verified :206-222), packages/web/**, or the sprint29 fixture directory.
- STRICTLY: Append new assertions in their own describe('PLAT-010: ...') block; do not reorder existing blocks. The diff on article.ts should be ~4 lines.
- STRICTLY: Grow PLAT-006 AC-3's key pin from seven to eight keys (declared in supersedes); no PLAT-006/PLAT-009 assertion is deleted or softened.

## SPECIFICATION

**Objective:** Close the platform seam the unfurl card depends on: the origin's public ArticleDoc JSON grows an updatedAt instant — the PRD's 'cached immutably keyed on token + updatedAt' is unimplementable without it — while the incumbent HTML branch stays byte-frozen at the sprint-29 comparator.

**Success state:** curl -s -H 'Accept: application/json' http://127.0.0.1:4111/article/share-e2e-figures | jq -r '.updatedAt // "MISSING"' prints an ISO-8601 instant beginning 20 (today it prints MISSING); the frozen comparator still renders at exactly 4026 bytes / the committed sha256; the extended projection test's key pin covers eight keys; hono-app.ts, the sprint29 fixture and every PLAT-006/PLAT-009 assertion are untouched.
**Ruling:** documents.updated_at does not exist as a column. The task projects the row's last-write instant via GREATEST(created_at, COALESCE(published_at, created_at)) AS updated_at — for every seeded document a 20-prefixed ISO instant, satisfying gate steps 3-4 unchanged. A future true documents.updated_at column swaps in with zero consumer change.

## CAPABILITY CHAIN

- **Touches:** CAP-EDGE-01
- **Provides:** ["origin ArticleDoc JSON carries updatedAt (ISO-8601 string, key omitted when null, never null) — the immutable cache key READ03-004's ?v= card URL and READ03-001's og head compose from"]
- **Consumes:** ["documents.created_at + documents.published_at (aliased SQL expression — see specification.ruling)", "packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json (READ-only oracle)"]
- **Boundary contracts:

- updatedAt carries the exact publishedAt shape rule (key omitted when null, never null)
- articleHtml output for the frozen comparator stays byte-identical: 4026 bytes, sha256 8774761a66d76b01f8f38470a09a5781a1e7a9b88253847e10eef44d1e7912b9, fixture never regenerated
- the projection flows through selectPublicArticle alone — hono-app.ts is not modified

## FIXTURES (shared seed map)

```json
{
  "seeded_figures_doc": {
    "description": "Seeded document 12 at token share-e2e-figures, published_at NULL, created_at now() at seed time — its last-write instant projects a 20-prefixed ISO-8601 updatedAt. Today the origin ArticleDoc carries no updatedAt.",
    "seed_method": "cli",
    "records": [
      "GET /article/share-e2e-figures with Accept: application/json returns 200 today with seven ArticleDoc keys and no updatedAt"
    ]
  },
  "frozen_comparator": {
    "description": "Seeded document 1 at token e2e-share-token-00000000-0000-4000-8000-000000000001, created_at pinned (FIX-PLAT-009-1): its articleHtml output is the frozen mk6 cutover comparator — 4026 bytes, committed sha256 — pinned by the baseline fixture this task may only READ.",
    "seed_method": "cli",
    "records": [
      "packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json pins byteLength 4026 and that sha256"
    ]
  },
  "updated-at-row": {
    "description": "The literal PublicArticleRow seam inside the extended projection test (the LONG_FORM_ROW pattern): one row with updated_at set and one with updated_at null — proving both branches of the mapping grammar without I/O.",
    "seed_method": "cli",
    "records": [
      "articleDocFromRow is a pure literal-in/literal-out function (article.ts:14-15)"
    ]
  }
}
```

## ACCEPTANCE CRITERIA (TDD beads)

### AC-1: The origin ArticleDoc JSON carries updatedAt as an ISO-8601 instant [PRIMARY]

**GIVEN:** the seed has run and the origin is serving /article/:shareToken on 127.0.0.1:4111
**WHEN:** the public article JSON is projected through the real selectPublicArticle / articleDocFromRow for share-e2e-figures
**THEN:** the ArticleDoc JSON carries updatedAt as a 20-prefixed ISO-8601 string — never MISSING, never null

- **FLOW_REF:** None
- **TEST_TIER:** integration
- **VERIFICATION_SERVICE:** the real seeded Postgres database and the platform vitest integration lane (the real exported articleDocFromRow/selectPublicArticle — no mock, no stub)
- **SURFACE_POLICY:** None
- **TDD_STATE:** none
- **TEST_FILE:** packages/platform/tests/integration/service/article-provenance-projection.test.ts
- **TEST_FUNCTION:** `PLAT-010 AC-1: row mapping emits updatedAt as an ISO-8601 string`
- **VERIFY:** `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts -t "PLAT-010 AC-1: row mapping emits updatedAt as an ISO-8601 string"`

**SCENARIO:**
```json
{
  "primary": true,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "the real seeded Postgres database and the platform vitest integration lane",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "updated_at is not added to the SELECT — the ArticleDoc JSON keeps omitting updatedAt (today's MISSING signature)",
      "the SELECT names a bare updated_at column that does not exist, 42703-failing every /article request including the frozen comparator HTML",
      "articleDocFromRow maps updated_at to null instead of omitting the key, or to an epoch number instead of an ISO-8601 string",
      "the assertion checks a hand-written literal JSON instead of the real exported mapping — a static shell"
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
          "GET http://127.0.0.1:4111/article/share-e2e-figures with Accept: application/json and read .updatedAt (gate step 3's exact jq probe)"
        ]
      },
      "end_state": {
        "must_observe": [
          "jq -r '.updatedAt // \"MISSING\"' prints an ISO-8601 instant beginning 20",
          "the serialized ArticleDoc carries exactly 8 keys (the 7 incumbent keys plus updatedAt) — none dropped"
        ],
        "must_not_observe": [
          "MISSING",
          "\"updatedAt\":null",
          "an epoch-milliseconds number",
          "the empty/start signature (0 matches / absent element)"
        ]
      }
    },
    {
      "start_ref": "updated-at-row",
      "action": {
        "actor": "cli_user",
        "steps": [
          "call the real exported articleDocFromRow on the literal row with updated_at: new Date('2026-09-08T12:00:00Z')"
        ]
      },
      "end_state": {
        "must_observe": [
          "doc.updatedAt === '2026-09-08T12:00:00.000Z'"
        ],
        "must_not_observe": [
          "undefined (the key not projected)",
          "null",
          "the empty/start signature (0 matches / absent element)"
        ]
      }
    }
  ]
}
```

### AC-2: updatedAt follows the publishedAt shape rule — key omitted when null, never null

**GIVEN:** the extended projection test and a literal row whose updated_at is null
**WHEN:** articleDocFromRow maps it and the doc is JSON-serialized
**THEN:** the serialized ArticleDoc contains zero occurrences of updatedAt — the key is omitted, never emitted as null

- **FLOW_REF:** None
- **TEST_TIER:** integration
- **VERIFICATION_SERVICE:** the real seeded Postgres database and the platform vitest integration lane
- **SURFACE_POLICY:** None
- **TDD_STATE:** none
- **TEST_FILE:** packages/platform/tests/integration/service/article-provenance-projection.test.ts
- **TEST_FUNCTION:** `PLAT-010 AC-2: row mapping omits updatedAt when null (never null)`
- **VERIFY:** `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts -t "PLAT-010 AC-2: row mapping omits updatedAt when null (never null)"`

**SCENARIO:**
```json
{
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "the real seeded Postgres database and the platform vitest integration lane",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the mapping emits \"updatedAt\":null instead of omitting the key — the exact anti-shape PLAT-006 AC-2 forbids for publishedAt",
      "the test only asserts doc.updatedAt is undefined without excluding the serialized null form",
      "the superseded PLAT-006 AC-3 pin is left at seven keys, so the eighth key is invisible to the key-set oracle"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "updated-at-row",
      "action": {
        "actor": "cli_user",
        "steps": [
          "call articleDocFromRow on the literal row with updated_at: null and JSON.stringify the result (the PLAT-006 AC-2 pattern, test lines 72-81)"
        ]
      },
      "end_state": {
        "must_observe": [
          "JSON.stringify(doc) contains 0 occurrences of the substring updatedAt",
          "Object.keys(doc) has length exactly 8 and includes 'updatedAt'"
        ],
        "must_not_observe": [
          "\"updatedAt\":null",
          "an empty serialized object"
        ]
      }
    }
  ]
}
```

### AC-3: articleHtml ignores updatedAt — the sprint-29 comparator stays byte-frozen

**GIVEN:** updatedAt present on the ArticleDoc and the committed sprint-29 baseline fixture
**WHEN:** articleHtml renders the frozen comparator doc with and without updatedAt
**THEN:** the two renders are byte-identical at exactly 4026 bytes with the committed sha256, read from the baseline file

- **FLOW_REF:** None
- **TEST_TIER:** integration
- **VERIFICATION_SERVICE:** the real seeded Postgres database and the platform vitest integration lane (the real exported articleHtml + the committed baseline fixture)
- **SURFACE_POLICY:** None
- **TDD_STATE:** none
- **TEST_FILE:** packages/platform/tests/integration/service/article-provenance-projection.test.ts
- **TEST_FUNCTION:** `PLAT-010 AC-3: articleHtml ignores updatedAt — the frozen comparator stays byte-identical`
- **VERIFY:** `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts -t "PLAT-010 AC-3: articleHtml ignores updatedAt — the frozen comparator stays byte-identical"`

**SCENARIO:**
```json
{
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "the real seeded Postgres database and the platform vitest integration lane",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "articleHtml is edited to render updatedAt — the byte count moves off 4026",
      "the byte-freeze is asserted against a hardcoded literal instead of the committed baseline file",
      "the baseline JSON is regenerated to match a drifted output — the pin deleted rather than satisfied",
      "the comparator assertion is skipped or softened to a range"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "frozen_comparator",
      "action": {
        "actor": "cli_user",
        "steps": [
          "run the -t 'PLAT-010 AC-3' token: articleHtml({...FROZEN_COMPARATOR_DOC, updatedAt: '2026-09-08T00:00:00.000Z'}) vs articleHtml(FROZEN_COMPARATOR_DOC), against loadPreFreezeBaseline()"
        ]
      },
      "end_state": {
        "must_observe": [
          "the two renders are byte-identical: both exactly 4026 bytes with sha256 8774761a66d76b01f8f38470a09a5781a1e7a9b88253847e10eef44d1e7912b9",
          "the render is exactly 4026 bytes",
          "its sha256 is 8774761a66d76b01f8f38470a09a5781a1e7a9b88253847e10eef44d1e7912b9, read from the committed fixture"
        ],
        "must_not_observe": [
          "a byte length other than 4026",
          "any updatedAt substring in the rendered HTML",
          "a modified or regenerated baseline fixture",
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
| TC-1 | The AC-1 projection test passes against the real exported mapping — 1 matched, 0 failed. | AC-1 | `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts -t "PLAT-010 AC-1: row mapping ` |
| TC-2 | The AC-2 omit-when-null test passes: zero serialized updatedAt occurrences for a null row. | AC-2 | `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts -t "PLAT-010 AC-2: row mapping ` |
| TC-3 | The AC-3 byte-proof passes: 4026 bytes, the committed sha256, byte-identical with/without updatedAt. | AC-3 | `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts -t "PLAT-010 AC-3: articleHtml ` |
| TC-4 | The superseded PLAT-006 AC-3 key pin now asserts exactly eight keys (updatedAt included) and passes. | AC-1 | `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts -t "eight expected keys"` |

## READING LIST

- `packages/platform/src/http/article.ts`:4-42 — PublicArticleRow, articleDocFromRow (the publishedAt omit-when-null tail at :24 is the exact grammar to twin) and selectPublicArticle's SELECT to extend
- `packages/platform/src/http/article.ts`:86-100 — ArticleDoc type gains updatedAt?: string; articleHtml is read to confirm it never references updatedAt
- `packages/platform/tests/integration/service/article-provenance-projection.test.ts`:31-96 — LONG_FORM_ROW literal-row seam, loadPreFreezeBaseline(), PLAT-006 AC-1..AC-3 — the seven-key pin grows to eight
- `packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json`:1-17 — the byte-freeze oracle — READ only, never regenerated
- `packages/platform/src/http/hono-app.ts`:200-237 — proof the projection needs no route change

## DESIGN

**References:**

- .spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/SPRINT.md (gate steps 3-4)
- .spec/prds/web-client/06-uc-read.md
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md

**Pattern:** Twin the publishedAt projection end-to-end (row type → SELECT column → mapping tail → optional ArticleDoc field → omit-when-null pin → ignores-it byte-proof).

**Pattern source:** PLAT-006 (sprint-02) established the projection+freeze shape; PLAT-009 (sprint-03) the open-the-file-only-if-its-pins-still-pass discipline.

**Anti-pattern:** Rendering updatedAt into articleHtml to 'prove' the projection — it would move the frozen 4026 bytes; the JSON key alone is the deliverable.



## AGENT ASSIGNMENT

**Implementer:** mastra-implementer — 

**Reviewer:** per sprint dispatch (a different specialist than the implementer)

## DEPENDENCIES

- **Depends on:** —
- **Blocks:** READ03-001, READ03-004, READ03-005

## CODING STANDARDS

- biome.json formatting; no new dependency
- vitest.workspace.ts lane discipline — this file belongs to the integration project; never a new test file
- /Users/justinrich/Projects/brain/docs/TESTING-HIERARCHY.md

</details>

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "PLAT-010",
  "tdd_mode": "skipped",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": false,
    "requires_seeded_evidence": false
  },
  "fixtures": {
    "seeded_figures_doc": {
      "description": "Seeded document 12 at token share-e2e-figures, published_at NULL, created_at now() at seed time — its last-write instant projects a 20-prefixed ISO-8601 updatedAt. Today the origin ArticleDoc carries no updatedAt.",
      "seed_method": "cli",
      "records": [
        "GET /article/share-e2e-figures with Accept: application/json returns 200 today with seven ArticleDoc keys and no updatedAt"
      ]
    },
    "frozen_comparator": {
      "description": "Seeded document 1 at token e2e-share-token-00000000-0000-4000-8000-000000000001, created_at pinned (FIX-PLAT-009-1): its articleHtml output is the frozen mk6 cutover comparator — 4026 bytes, committed sha256 — pinned by the baseline fixture this task may only READ.",
      "seed_method": "cli",
      "records": [
        "packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json pins byteLength 4026 and that sha256"
      ]
    },
    "updated-at-row": {
      "description": "The literal PublicArticleRow seam inside the extended projection test (the LONG_FORM_ROW pattern): one row with updated_at set and one with updated_at null — proving both branches of the mapping grammar without I/O.",
      "seed_method": "cli",
      "records": [
        "articleDocFromRow is a pure literal-in/literal-out function (article.ts:14-15)"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "name": "The origin ArticleDoc JSON carries updatedAt as an ISO-8601 instant",
      "maps_to_ac": null,
      "description": "GIVEN the seed has run and the origin is serving /article/:shareToken on 127.0.0.1:4111 WHEN the public article JSON is projected through the real selectPublicArticle / articleDocFromRow for share-e2e-figures THEN the ArticleDoc JSON carries updatedAt as a 20-prefixed ISO-8601 string — never MISSING, never null",
      "given": "the seed has run and the origin is serving /article/:shareToken on 127.0.0.1:4111",
      "when": "the public article JSON is projected through the real selectPublicArticle / articleDocFromRow for share-e2e-figures",
      "then": "the ArticleDoc JSON carries updatedAt as a 20-prefixed ISO-8601 string — never MISSING, never null",
      "flow_ref": null,
      "test_file": "packages/platform/tests/integration/service/article-provenance-projection.test.ts",
      "test_function": "PLAT-010 AC-1: row mapping emits updatedAt as an ISO-8601 string",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts -t \"PLAT-010 AC-1: row mapping emits updatedAt as an ISO-8601 string\"",
      "test_tier": "integration",
      "verification_service": "the real seeded Postgres database and the platform vitest integration lane (the real exported articleDocFromRow/selectPublicArticle — no mock, no stub)",
      "surface_policy": null,
      "scenario": {
        "primary": true,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "the real seeded Postgres database and the platform vitest integration lane",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "updated_at is not added to the SELECT — the ArticleDoc JSON keeps omitting updatedAt (today's MISSING signature)",
            "the SELECT names a bare updated_at column that does not exist, 42703-failing every /article request including the frozen comparator HTML",
            "articleDocFromRow maps updated_at to null instead of omitting the key, or to an epoch number instead of an ISO-8601 string",
            "the assertion checks a hand-written literal JSON instead of the real exported mapping — a static shell"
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
                "GET http://127.0.0.1:4111/article/share-e2e-figures with Accept: application/json and read .updatedAt (gate step 3's exact jq probe)"
              ]
            },
            "end_state": {
              "must_observe": [
                "jq -r '.updatedAt // \"MISSING\"' prints an ISO-8601 instant beginning 20",
                "the serialized ArticleDoc carries exactly 8 keys (the 7 incumbent keys plus updatedAt) — none dropped"
              ],
              "must_not_observe": [
                "MISSING",
                "\"updatedAt\":null",
                "an epoch-milliseconds number",
                "the empty/start signature (0 matches / absent element)"
              ]
            }
          },
          {
            "start_ref": "updated-at-row",
            "action": {
              "actor": "cli_user",
              "steps": [
                "call the real exported articleDocFromRow on the literal row with updated_at: new Date('2026-09-08T12:00:00Z')"
              ]
            },
            "end_state": {
              "must_observe": [
                "doc.updatedAt === '2026-09-08T12:00:00.000Z'"
              ],
              "must_not_observe": [
                "undefined (the key not projected)",
                "null",
                "the empty/start signature (0 matches / absent element)"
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
      "name": "updatedAt follows the publishedAt shape rule — key omitted when null, never null",
      "maps_to_ac": null,
      "description": "GIVEN the extended projection test and a literal row whose updated_at is null WHEN articleDocFromRow maps it and the doc is JSON-serialized THEN the serialized ArticleDoc contains zero occurrences of updatedAt — the key is omitted, never emitted as null",
      "given": "the extended projection test and a literal row whose updated_at is null",
      "when": "articleDocFromRow maps it and the doc is JSON-serialized",
      "then": "the serialized ArticleDoc contains zero occurrences of updatedAt — the key is omitted, never emitted as null",
      "flow_ref": null,
      "test_file": "packages/platform/tests/integration/service/article-provenance-projection.test.ts",
      "test_function": "PLAT-010 AC-2: row mapping omits updatedAt when null (never null)",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts -t \"PLAT-010 AC-2: row mapping omits updatedAt when null (never null)\"",
      "test_tier": "integration",
      "verification_service": "the real seeded Postgres database and the platform vitest integration lane",
      "surface_policy": null,
      "scenario": {
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "the real seeded Postgres database and the platform vitest integration lane",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the mapping emits \"updatedAt\":null instead of omitting the key — the exact anti-shape PLAT-006 AC-2 forbids for publishedAt",
            "the test only asserts doc.updatedAt is undefined without excluding the serialized null form",
            "the superseded PLAT-006 AC-3 pin is left at seven keys, so the eighth key is invisible to the key-set oracle"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "updated-at-row",
            "action": {
              "actor": "cli_user",
              "steps": [
                "call articleDocFromRow on the literal row with updated_at: null and JSON.stringify the result (the PLAT-006 AC-2 pattern, test lines 72-81)"
              ]
            },
            "end_state": {
              "must_observe": [
                "JSON.stringify(doc) contains 0 occurrences of the substring updatedAt",
                "Object.keys(doc) has length exactly 8 and includes 'updatedAt'"
              ],
              "must_not_observe": [
                "\"updatedAt\":null",
                "an empty serialized object"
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
      "name": "articleHtml ignores updatedAt — the sprint-29 comparator stays byte-frozen",
      "maps_to_ac": null,
      "description": "GIVEN updatedAt present on the ArticleDoc and the committed sprint-29 baseline fixture WHEN articleHtml renders the frozen comparator doc with and without updatedAt THEN the two renders are byte-identical at exactly 4026 bytes with the committed sha256, read from the baseline file",
      "given": "updatedAt present on the ArticleDoc and the committed sprint-29 baseline fixture",
      "when": "articleHtml renders the frozen comparator doc with and without updatedAt",
      "then": "the two renders are byte-identical at exactly 4026 bytes with the committed sha256, read from the baseline file",
      "flow_ref": null,
      "test_file": "packages/platform/tests/integration/service/article-provenance-projection.test.ts",
      "test_function": "PLAT-010 AC-3: articleHtml ignores updatedAt — the frozen comparator stays byte-identical",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts -t \"PLAT-010 AC-3: articleHtml ignores updatedAt — the frozen comparator stays byte-identical\"",
      "test_tier": "integration",
      "verification_service": "the real seeded Postgres database and the platform vitest integration lane (the real exported articleHtml + the committed baseline fixture)",
      "surface_policy": null,
      "scenario": {
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "the real seeded Postgres database and the platform vitest integration lane",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "articleHtml is edited to render updatedAt — the byte count moves off 4026",
            "the byte-freeze is asserted against a hardcoded literal instead of the committed baseline file",
            "the baseline JSON is regenerated to match a drifted output — the pin deleted rather than satisfied",
            "the comparator assertion is skipped or softened to a range"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "frozen_comparator",
            "action": {
              "actor": "cli_user",
              "steps": [
                "run the -t 'PLAT-010 AC-3' token: articleHtml({...FROZEN_COMPARATOR_DOC, updatedAt: '2026-09-08T00:00:00.000Z'}) vs articleHtml(FROZEN_COMPARATOR_DOC), against loadPreFreezeBaseline()"
              ]
            },
            "end_state": {
              "must_observe": [
                "the two renders are byte-identical: both exactly 4026 bytes with sha256 8774761a66d76b01f8f38470a09a5781a1e7a9b88253847e10eef44d1e7912b9",
                "the render is exactly 4026 bytes",
                "its sha256 is 8774761a66d76b01f8f38470a09a5781a1e7a9b88253847e10eef44d1e7912b9, read from the committed fixture"
              ],
              "must_not_observe": [
                "a byte length other than 4026",
                "any updatedAt substring in the rendered HTML",
                "a modified or regenerated baseline fixture",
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
      "description": "The AC-1 projection test passes against the real exported mapping — 1 matched, 0 failed.",
      "maps_to_ac": "AC-1",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts -t \"PLAT-010 AC-1: row mapping emits updatedAt as an ISO-8601 string\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The AC-2 omit-when-null test passes: zero serialized updatedAt occurrences for a null row.",
      "maps_to_ac": "AC-2",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts -t \"PLAT-010 AC-2: row mapping omits updatedAt when null (never null)\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "The AC-3 byte-proof passes: 4026 bytes, the committed sha256, byte-identical with/without updatedAt.",
      "maps_to_ac": "AC-3",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts -t \"PLAT-010 AC-3: articleHtml ignores updatedAt — the frozen comparator stays byte-identical\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "The superseded PLAT-006 AC-3 key pin now asserts exactly eight keys (updatedAt included) and passes.",
      "maps_to_ac": "AC-1",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts -t \"eight expected keys\""
    }
  ]
}
-->
