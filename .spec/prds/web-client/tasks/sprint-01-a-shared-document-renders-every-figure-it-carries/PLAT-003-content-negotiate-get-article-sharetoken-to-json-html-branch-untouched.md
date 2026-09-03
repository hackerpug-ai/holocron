# Task PLAT-003: Content-negotiate `GET /article/:shareToken` to JSON, HTML branch untouched
> Status: ✅ Completed
> Commit: 5286519cf59ea06efe0cbd3573aab5d84e3f64b4
> Reviewer: mastra-reviewer
> Completed: 2026-09-01T06:08:08Z

## What this does

The real origin returns raw ArticleDoc JSON for `Accept: application/json`, doctype HTML from `articleHtml` otherwise (with SEC-001 `<>&` escaping), and representation-correct 404 responses for private and unknown tokens.

## Why

Add an Accept-driven JSON branch to the existing public article route while preserving the incumbent HTML and authorization behavior.

## How to verify

`PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint16-public-article.test.ts -t 'PLAT-003 AC-1'`

## Scope

- packages/platform/src/http/hono-app.ts (MODIFY)
- packages/platform/tests/integration/service/sprint16-public-article.test.ts (MODIFY)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 01](./SPRINT.md)
> Status: Backlog
> Assignee: `mastra-implementer`
> Priority: P0
> Points: 2
> Wave: A
> Task type: FEATURE
> Proposed by: `mastra-planner`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Runtime commands

- **Test:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint16-public-article.test.ts -t 'PLAT-003 AC-1'`
- **Typecheck:** `pnpm --dir packages/platform typecheck`
- **Lint:** `pnpm exec biome check packages/platform/src/http/hono-app.ts packages/platform/tests/integration/service/sprint16-public-article.test.ts`

## Outcome

The real origin returns raw ArticleDoc JSON for `Accept: application/json`, doctype HTML from `articleHtml` otherwise (with SEC-001 `<>&` escaping), and representation-correct 404 responses for private and unknown tokens.

## Critical constraints

- MUST implement negotiation only at the existing route boundary.
- MUST exercise the route through a real Bun/Hono HTTP server and real Postgres.
- MUST preserve incumbent HTML bytes with a golden equality assertion.
- NEVER move the public route below scoped-key middleware.
- NEVER render Markdown into the JSON content field.
- NEVER return 200 for private or unknown tokens.
- NEVER mock fetch, Postgres, Hono or ArticleDoc selection.
- STRICTLY keep production changes in packages/platform/src/http/hono-app.ts; article selection and HTML rendering already exist.

## Done when

- [ ] AC-1: the response is 200 JSON and its content is the exact stored raw Markdown
- [ ] AC-2: no-Accept and `text/html` responses are doctype HTML from `articleHtml`. Bodies with `<>&` are escaped (SEC-001 rewrite); this is not a universal byte-for-byte freeze of pre-escape HTML.
- [ ] AC-3: all four responses are HTTP 404 with representation-appropriate bodies
- [ ] AC-4: both succeed without Set-Cookie or Vary: Cookie
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Specification

**Objective:** Add an Accept-driven JSON branch to the existing public article route while preserving the incumbent HTML and authorization behavior.

**Success state:** The real origin returns raw ArticleDoc JSON for `Accept: application/json`, doctype HTML from `articleHtml` otherwise (with SEC-001 `<>&` escaping), and representation-correct 404 responses for private and unknown tokens.

## Acceptance criteria

### AC-1: A JSON-accepting request receives raw ArticleDoc data [PRIMARY]

- **GIVEN:** the shared `live_public_article_pair` fixture and a running real origin
- **WHEN:** an anonymous client requests the public token with `Accept: application/json`
- **THEN:** the response is 200 JSON and its content is the exact stored raw Markdown
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real Hono HTTP server and real Postgres holocron_nonprod
- **TDD_STATE:** `none`
- **VERIFY:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint16-public-article.test.ts -t 'PLAT-003 AC-1'`

#### Scenario contract

```json
{
  "tier": "visible",
  "test_tier": "integration",
  "primary": true,
  "verification_service": "real Hono HTTP server and real Postgres holocron_nonprod",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the HTTP client is mocked",
      "the route returns a static JSON object unrelated to Postgres",
      "the content field is rendered HTML rather than stored Markdown"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "live_public_article_pair",
      "action": {
        "actor": "anonymous_reader",
        "steps": [
          "start the real platform service",
          "GET `/article/sprint16-public-article` with `Accept: application/json`",
          "parse the actual response body as JSON"
        ]
      },
      "end_state": {
        "must_observe": [
          "HTTP status 200",
          "Content-Type begins `application/json`",
          "JSON title equals `Public article`",
          "JSON content equals the stored literal `# Public article`"
        ],
        "must_not_observe": [
          "an empty content field",
          "`<!DOCTYPE html>` in the JSON body",
          "HTTP status 0"
        ]
      }
    }
  ],
  "id": "SC-PLAT-003-1"
}
```

### AC-2: The incumbent HTML representation remains doctype HTML (escaping admitted)

- **GIVEN:** the same public fixture and the incumbent articleHtml golden body
- **WHEN:** the public token is requested with no Accept header and with `Accept: text/html`
- **THEN:** both responses are `articleHtml` doctype HTML. Content containing `<>&` is escaped (SEC-001); golden comparison is against the current escaped renderer, not a pre-escape snapshot.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real Hono HTTP server and real Postgres holocron_nonprod
- **TDD_STATE:** `none`
- **VERIFY:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint16-public-article.test.ts -t 'PLAT-003 AC-2'`

#### Scenario contract

```json
{
  "tier": "visible",
  "test_tier": "integration",
  "primary": false,
  "verification_service": "real Hono HTTP server and real Postgres holocron_nonprod",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "mutation control: append one ASCII space to the production HTML branch response; `html_body_sha256_match_count` becomes 0 instead of 2 and the AC fails",
      "mutation control: remove the first doctype byte from the production HTML branch; `doctype_exact_match_count` becomes 0 instead of 2 and the AC fails",
      "mutation control: route no-Accept traffic through the JSON branch; `html_content_type_match_count` becomes 1 instead of 2 and the AC fails"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "live_public_article_pair",
      "action": {
        "actor": "anonymous_reader",
        "steps": [
          "GET the public article with no Accept header",
          "GET the same article with `Accept: text/html`",
          "compare both bodies with the incumbent articleHtml output"
        ]
      },
      "end_state": {
        "must_observe": [
          "`html_status_200_count:2`",
          "`html_content_type_match_count:2` for literal prefix `text/html`",
          "`doctype_exact_match_count:2` for literal first line `<!DOCTYPE html>`",
          "`html_body_nonempty_count:2`",
          "`html_body_byte_length_match_count:2` against the independently captured incumbent golden byte length",
          "`html_body_sha256_match_count:2` against the independently captured incumbent golden SHA-256"
        ],
        "must_not_observe": [
          "`html_body_nonempty_count:0` or an empty HTML body",
          "`html_body_sha256_match_count:0`",
          "`html_body_byte_length_match_count:0`",
          "Content-Type `application/json`",
          "a body beginning `{`"
        ]
      }
    }
  ],
  "id": "SC-PLAT-003-2"
}
```

### AC-3: Private and unknown tokens remain real 404s in both representations

- **GIVEN:** the shared public/private fixture
- **WHEN:** private and unknown tokens are requested as JSON and HTML
- **THEN:** all four responses are HTTP 404 with representation-appropriate bodies
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real Hono HTTP server and real Postgres holocron_nonprod
- **TDD_STATE:** `none`
- **VERIFY:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint16-public-article.test.ts -t 'PLAT-003 AC-3'`

#### Scenario contract

```json
{
  "tier": "visible",
  "test_tier": "integration",
  "primary": false,
  "verification_service": "real Hono HTTP server and real Postgres holocron_nonprod",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the is_public predicate is omitted",
      "the JSON branch returns 200 with `{error:'not_found'}`",
      "the test stubs selection to always return null"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "live_public_article_pair",
      "action": {
        "actor": "anonymous_reader",
        "steps": [
          "request private and unknown tokens with `Accept: application/json`",
          "request private and unknown tokens with `Accept: text/html`"
        ]
      },
      "end_state": {
        "must_observe": [
          "all 4 responses have HTTP status 404",
          "both JSON responses have Content-Type beginning `application/json` and error `not_found`",
          "both HTML responses have Content-Type beginning `text/html` and the incumbent not-found document"
        ],
        "must_not_observe": [
          "HTTP 200 for a private token",
          "HTTP 200 for an unknown token",
          "an empty 404 response body"
        ]
      }
    }
  ],
  "id": "SC-PLAT-003-3"
}
```

### AC-4: The public route remains anonymous and cookie-independent

- **GIVEN:** the shared fixture and a client sending no cookie, API key or Authorization header
- **WHEN:** the client requests both JSON and HTML public representations
- **THEN:** both succeed without Set-Cookie or Vary: Cookie
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real Hono HTTP server and real Postgres holocron_nonprod
- **TDD_STATE:** `none`
- **VERIFY:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint16-public-article.test.ts -t 'PLAT-003 AC-4'`

#### Scenario contract

```json
{
  "tier": "visible",
  "test_tier": "integration",
  "primary": false,
  "verification_service": "real Hono HTTP server and real Postgres holocron_nonprod",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "disconnect control: disconnect the public route from its anonymous pre-auth registration by moving it behind scoped-key middleware; with no Authorization or Cookie header both real HTTP responses become 401/403, `anonymous_success_count:0`, and the AC fails instead of accepting a static 200 response",
      "mutation control: add `Set-Cookie: session=broken` to both representations; `set_cookie_header_count` becomes 2 instead of 0 and the AC fails",
      "mutation control: add `Vary: Cookie` to both representations; `vary_cookie_header_count` becomes 2 instead of 0 and the AC fails"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "live_public_article_pair",
      "action": {
        "actor": "anonymous_reader",
        "steps": [
          "send an unauthenticated JSON request for the public token",
          "send an unauthenticated HTML request for the same token",
          "inspect status and response headers"
        ]
      },
      "end_state": {
        "must_observe": [
          "`anonymous_success_count:2` with literal HTTP status 200 for both requests",
          "`authorization_header_sent_count:0` and `cookie_header_sent_count:0`",
          "`set_cookie_header_count:0`",
          "`vary_cookie_header_count:0`",
          "the JSON response contains literal title `Public article`",
          "the HTML response starts with literal `<!DOCTYPE html>`"
        ],
        "must_not_observe": [
          "`anonymous_success_count:0` or HTTP 401/403",
          "`set_cookie_header_count:1`",
          "`vary_cookie_header_count:1`",
          "`anonymous_response_nonempty_count:0` or an empty anonymous response"
        ]
      }
    }
  ],
  "id": "SC-PLAT-003-4"
}
```

## Test criteria

| ID | Maps to | Boolean criterion | Verify |
|---|---|---|---|
| TC-1 | AC-1 | A real JSON request returns the stored ArticleDoc and raw Markdown. | `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint16-public-article.test.ts -t 'PLAT-003 AC-1'` |
| TC-2 | AC-2 | No-Accept and text/html requests retain the incumbent HTML bytes. | `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint16-public-article.test.ts -t 'PLAT-003 AC-2'` |
| TC-3 | AC-3 | Private and unknown tokens return real 404s in JSON and HTML. | `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint16-public-article.test.ts -t 'PLAT-003 AC-3'` |
| TC-4 | AC-4 | Anonymous JSON and HTML responses set no cookie and do not vary on Cookie. | `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint16-public-article.test.ts -t 'PLAT-003 AC-4'` |

## Reading list

1. `packages/platform/src/http/hono-app.ts` — [PRIMARY PATTERN] Existing public route placement, article selection and HTML response.
2. `packages/platform/src/http/article.ts` — Read-only ArticleDoc selection, `is_public` predicate, articleHtml and notFoundHtml contracts.
3. `packages/platform/tests/integration/service/sprint16-public-article.test.ts` — Existing real Postgres, BlobStore and Hono public-article assertions.
4. `packages/platform/tests/integration/service/harness.ts` — Real Bun subprocess readiness and teardown.

## Guardrails

### WRITE-ALLOWED

- packages/platform/src/http/hono-app.ts (MODIFY)
- packages/platform/tests/integration/service/sprint16-public-article.test.ts (MODIFY)

### WRITE-PROHIBITED

- packages/platform/src/http/article.ts
- packages/platform/src/http/middleware/scoped-key.ts
- packages/platform/src/db/**
- packages/docs-reader/**
- packages/web/**
- Any file not listed in write_allowed

## Code pattern and design

### References

- .spec/prds/web-client/10-technical-requirements/04-api-design.md

### Pattern

One route, shared selection and authorization, representation-specific success and not-found responses.

**Pattern source:** packages/platform/src/http/hono-app.ts

### Interaction notes

- Branch on the request's accepted representation after `selectPublicArticle` succeeds. Return the existing article object for JSON; call the existing articleHtml function unchanged for HTML.

**Anti-pattern:** Adding a second public endpoint or duplicating selectPublicArticle, which would create two authorization paths.

## Agent instructions

For each acceptance criterion:

1. **RED:** Write the smallest real test for the criterion, run its exact verify command, and preserve the failing output.
2. **GREEN:** Implement only enough production behavior to make that test pass against the named real service.
3. **REFACTOR:** Keep the criterion green while removing duplication or clarifying the touched code.
4. Commit the validated task on the assigned branch. Never merge, push to trunk, remove worktrees, skip hooks, or report stubbed behavior as complete.

## Orchestrator verification protocol

1. Verify recorded RED evidence fails for the intended missing behavior.
2. Re-run each AC and TC verify command independently.
3. Run the Evidence Gates and reject skipped, mocked, empty, static-shell, or disconnected-service proof.
4. Compare `git diff --name-only` with WRITE-ALLOWED.
5. Validate the embedded REQUIREMENT-CONTRACT and scenario evidence before review.

## Agent assignment

- **Implementer:** `mastra-implementer`
- **Planner provenance:** `mastra-planner`
- **Rationale:** The change is a narrow Hono origin contract inside packages/platform, verified through the existing real-service Postgres integration harness.
- **Reviewer:** Use the matching project-local reviewer; use `security-reviewer` for security-boundary changes.

## Evidence gates

- **AC-1:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint16-public-article.test.ts -t 'PLAT-003 AC-1'`
- **AC-2:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint16-public-article.test.ts -t 'PLAT-003 AC-2'`
- **AC-3:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint16-public-article.test.ts -t 'PLAT-003 AC-3'`
- **AC-4:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint16-public-article.test.ts -t 'PLAT-003 AC-4'`
- **real-public-article-integration:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint16-public-article.test.ts` — exit 0 with no skipped tests and a real Bun service
- **typecheck:** `pnpm --dir packages/platform typecheck` — exit 0
- **lint:** `pnpm exec biome check packages/platform/src/http/hono-app.ts packages/platform/tests/integration/service/sprint16-public-article.test.ts` — exit 0
- **stub-scan:** `rg -n 'mock|stub|skip|todo|fake success|placeholder' packages/platform/src/http/hono-app.ts packages/platform/tests/integration/service/sprint16-public-article.test.ts` — No newly introduced mocked, skipped, placeholder or fake-success path

The embedded scenario contract was validated during planning with `validate_scenario.py`; the durable task charter is validated with `~/Projects/brain/scripts/surface/surface charter validate <task-file>`.

## Review criteria

- Every AC has real RED evidence and independently reproducible GREEN evidence.
- Tests exercise the named real service and fail if that integration breaks.
- No core behavior is mocked, stubbed, skipped, or replaced with test-only instrumentation.
- The implementation stays within WRITE-ALLOWED and preserves every critical constraint.
- The reviewer records `APPROVED` or actionable `NEEDS_FIXES` findings tied to evidence.

## Dependencies

### Depends on

- None.

### Blocks

- WEB-004
- WEB-010

## Notes

### PRD references

- .spec/prds/web-client/README.md — blocking prerequisite 5
- .spec/prds/web-client/06-uc-read.md — UC-READ-01 AC-1 and AC-2
- .spec/prds/web-client/10-technical-requirements/04-api-design.md — public document origin contract
- .spec/prds/web-client/11-e2e-testing-criteria.md — T-READ-010
- .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/SPRINT.md — gate steps 7-9

### Boundary contracts

- The public route remains above createScopedKeyMiddleware and requires no cookie or API key.
- The `is_public = true` predicate in selectPublicArticle remains the authorization boundary.
- A request accepting `application/json` receives the existing ArticleDoc data with raw Markdown content.
- Requests not accepting JSON retain the existing HTML body, status and content type (doctype HTML from `articleHtml`). `<>&` in stored content is escaped (SEC-001); that rewrite is admitted, not a contradiction of the HTML branch remaining the default.
- Unknown and private tokens remain HTTP 404; no representation may return 200 with an error-shaped body.
- No response sets a cookie or varies on Cookie.

### Provides

- public-article-json-origin-contract
- raw-markdown-content-response
- representation-correct-public-article-404

### Consumes

- existing selectPublicArticle is_public query
- existing ArticleDoc shape
- existing articleHtml and notFoundHtml renderers
- existing unauthenticated public route placement

### Capabilities

- CAP-EDGE-01
- CAP-AUTH-02

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "PLAT-003",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "live_public_article_pair": {
      "description": "A real Postgres migration fixture used by the existing service integration test, with one public and one private document and the real Hono subprocess.",
      "seed_method": "migration_fixture",
      "records": [
        "public token `sprint16-public-article` has title `Public article` and raw Markdown content `# Public article`",
        "private token `sprint16-private-article` has is_public false",
        "unknown token `sprint16-missing-article` has no documents row",
        "the service is booted through packages/platform/tests/integration/service/harness.ts"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "the response is 200 JSON and its content is the exact stored raw Markdown",
      "verify": "PLATFORM_IT=1 DATABASE_URL=\"${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}\" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint16-public-article.test.ts -t 'PLAT-003 AC-1'",
      "maps_to_ac": null,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": true,
        "verification_service": "real Hono HTTP server and real Postgres holocron_nonprod",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the HTTP client is mocked",
            "the route returns a static JSON object unrelated to Postgres",
            "the content field is rendered HTML rather than stored Markdown"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "live_public_article_pair",
            "action": {
              "actor": "anonymous_reader",
              "steps": [
                "start the real platform service",
                "GET `/article/sprint16-public-article` with `Accept: application/json`",
                "parse the actual response body as JSON"
              ]
            },
            "end_state": {
              "must_observe": [
                "HTTP status 200",
                "Content-Type begins `application/json`",
                "JSON title equals `Public article`",
                "JSON content equals the stored literal `# Public article`"
              ],
              "must_not_observe": [
                "an empty content field",
                "`<!DOCTYPE html>` in the JSON body",
                "HTTP status 0"
              ]
            }
          }
        ],
        "id": "SC-PLAT-003-1"
      }
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "no-Accept and text/html responses are doctype HTML from articleHtml; bodies with <>& are escaped (SEC-001 rewrite)",
      "verify": "PLATFORM_IT=1 DATABASE_URL=\"${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}\" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint16-public-article.test.ts -t 'PLAT-003 AC-2'",
      "maps_to_ac": null,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": false,
        "verification_service": "real Hono HTTP server and real Postgres holocron_nonprod",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "mutation control: append one ASCII space to the production HTML branch response; `html_body_sha256_match_count` becomes 0 instead of 2 and the AC fails",
            "mutation control: remove the first doctype byte from the production HTML branch; `doctype_exact_match_count` becomes 0 instead of 2 and the AC fails",
            "mutation control: route no-Accept traffic through the JSON branch; `html_content_type_match_count` becomes 1 instead of 2 and the AC fails"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "live_public_article_pair",
            "action": {
              "actor": "anonymous_reader",
              "steps": [
                "GET the public article with no Accept header",
                "GET the same article with `Accept: text/html`",
                "compare both bodies with the incumbent articleHtml output"
              ]
            },
            "end_state": {
              "must_observe": [
                "`html_status_200_count:2`",
                "`html_content_type_match_count:2` for literal prefix `text/html`",
                "`doctype_exact_match_count:2` for literal first line `<!DOCTYPE html>`",
                "`html_body_nonempty_count:2`",
                "`html_body_byte_length_match_count:2` against the independently captured incumbent golden byte length",
                "`html_body_sha256_match_count:2` against the independently captured incumbent golden SHA-256"
              ],
              "must_not_observe": [
                "`html_body_nonempty_count:0` or an empty HTML body",
                "`html_body_sha256_match_count:0`",
                "`html_body_byte_length_match_count:0`",
                "Content-Type `application/json`",
                "a body beginning `{`"
              ]
            }
          }
        ],
        "id": "SC-PLAT-003-2"
      }
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "all four responses are HTTP 404 with representation-appropriate bodies",
      "verify": "PLATFORM_IT=1 DATABASE_URL=\"${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}\" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint16-public-article.test.ts -t 'PLAT-003 AC-3'",
      "maps_to_ac": null,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": false,
        "verification_service": "real Hono HTTP server and real Postgres holocron_nonprod",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the is_public predicate is omitted",
            "the JSON branch returns 200 with `{error:'not_found'}`",
            "the test stubs selection to always return null"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "live_public_article_pair",
            "action": {
              "actor": "anonymous_reader",
              "steps": [
                "request private and unknown tokens with `Accept: application/json`",
                "request private and unknown tokens with `Accept: text/html`"
              ]
            },
            "end_state": {
              "must_observe": [
                "all 4 responses have HTTP status 404",
                "both JSON responses have Content-Type beginning `application/json` and error `not_found`",
                "both HTML responses have Content-Type beginning `text/html` and the incumbent not-found document"
              ],
              "must_not_observe": [
                "HTTP 200 for a private token",
                "HTTP 200 for an unknown token",
                "an empty 404 response body"
              ]
            }
          }
        ],
        "id": "SC-PLAT-003-3"
      }
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "both succeed without Set-Cookie or Vary: Cookie",
      "verify": "PLATFORM_IT=1 DATABASE_URL=\"${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}\" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint16-public-article.test.ts -t 'PLAT-003 AC-4'",
      "maps_to_ac": null,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": false,
        "verification_service": "real Hono HTTP server and real Postgres holocron_nonprod",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "disconnect control: disconnect the public route from its anonymous pre-auth registration by moving it behind scoped-key middleware; with no Authorization or Cookie header both real HTTP responses become 401/403, `anonymous_success_count:0`, and the AC fails instead of accepting a static 200 response",
            "mutation control: add `Set-Cookie: session=broken` to both representations; `set_cookie_header_count` becomes 2 instead of 0 and the AC fails",
            "mutation control: add `Vary: Cookie` to both representations; `vary_cookie_header_count` becomes 2 instead of 0 and the AC fails"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "live_public_article_pair",
            "action": {
              "actor": "anonymous_reader",
              "steps": [
                "send an unauthenticated JSON request for the public token",
                "send an unauthenticated HTML request for the same token",
                "inspect status and response headers"
              ]
            },
            "end_state": {
              "must_observe": [
                "`anonymous_success_count:2` with literal HTTP status 200 for both requests",
                "`authorization_header_sent_count:0` and `cookie_header_sent_count:0`",
                "`set_cookie_header_count:0`",
                "`vary_cookie_header_count:0`",
                "the JSON response contains literal title `Public article`",
                "the HTML response starts with literal `<!DOCTYPE html>`"
              ],
              "must_not_observe": [
                "`anonymous_success_count:0` or HTTP 401/403",
                "`set_cookie_header_count:1`",
                "`vary_cookie_header_count:1`",
                "`anonymous_response_nonempty_count:0` or an empty anonymous response"
              ]
            }
          }
        ],
        "id": "SC-PLAT-003-4"
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "primary": false,
      "description": "A real JSON request returns the stored ArticleDoc and raw Markdown.",
      "verify": "PLATFORM_IT=1 DATABASE_URL=\"${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}\" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint16-public-article.test.ts -t 'PLAT-003 AC-1'",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "No-Accept and text/html requests retain the incumbent HTML bytes.",
      "verify": "PLATFORM_IT=1 DATABASE_URL=\"${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}\" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint16-public-article.test.ts -t 'PLAT-003 AC-2'",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "Private and unknown tokens return real 404s in JSON and HTML.",
      "verify": "PLATFORM_IT=1 DATABASE_URL=\"${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}\" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint16-public-article.test.ts -t 'PLAT-003 AC-3'",
      "maps_to_ac": "AC-3"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "primary": false,
      "description": "Anonymous JSON and HTML responses set no cookie and do not vary on Cookie.",
      "verify": "PLATFORM_IT=1 DATABASE_URL=\"${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}\" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint16-public-article.test.ts -t 'PLAT-003 AC-4'",
      "maps_to_ac": "AC-4"
    }
  ]
}
-->

</details>
