# Task WEB-004: Wire `/d/[token]` to the real origin document and its not-found branch
> Status: ✅ Completed
> Commit: a547ff07c3b7157efe5f2221056815aa906f1d13
> Reviewer: nextjs-reviewer
> Completed: 2026-09-01T08:58:12Z

## What this does

The built public Worker renders the real origin markdown at `/d/[token]` and returns the existing withdrawn page for an absent or revoked document.

## Why

PRD references: .spec/prds/web-client/06-uc-read.md#uc-read-01, .spec/prds/web-client/06-uc-read.md#uc-read-05, .spec/prds/web-client/10-technical-requirements/04-api-design.md, .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md, .spec/prds/web-client/10-technical-requirements/10-routing.md, .spec/prds/web-client/11-e2e-testing-criteria.md#uc-read-01

## How to verify

`E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-reader-page.spec.ts --grep 'renders seeded origin document'`

## Scope

- packages/web/app/(public)/d/[token]/page.tsx
- packages/web/e2e/public-reader-page.spec.ts

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 01](./SPRINT.md)
> Status: Backlog
> Assignee: `nextjs-implementer`
> Priority: Not specified
> Points: 3
> Wave: C
> Task type: FEATURE
> Proposed by: `nextjs-planner`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Runtime commands

- **Test:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-reader-page.spec.ts --grep 'renders seeded origin document'`
- **Typecheck:** `pnpm --filter @holocron/web typecheck`
- **Lint:** `pnpm --filter @holocron/web lint`

## Outcome

The built public Worker renders the real origin markdown at `/d/[token]` and returns the existing withdrawn page for an absent or revoked document.

## Critical constraints

- Delete the hardcoded `getPublicDocument` response; do not retain a fallback document or success path.
- Do not mock fetch, Hono, Postgres, Worker responses, browser images, or origin metadata.
- Use Next `notFound()` for an origin 404; do not hand-render a second withdrawn state.
- Do not add a Client Component, loading shell, or new markdown renderer.

## Done when

- [ ] AC-1: The Server Component renders the seeded document body instead of `Untitled` and exposes five image elements in the response.
- [ ] AC-2: Publisher matches the origin HTML footer identity ("Shared from Holocron"); publication time, category, reading time, word count, markdown, and `/d/<token>/assets` base are populated from origin data rather than fabricated defaults.
- [ ] AC-3: The actual origin body renders once and the renderer invents no figures.
- [ ] AC-4: The route calls `notFound()` and emits the existing calm withdrawn page with HTTP 404 rather than a stub, blank response, or server error.
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Specification

**Objective:** PRD references: .spec/prds/web-client/06-uc-read.md#uc-read-01, .spec/prds/web-client/06-uc-read.md#uc-read-05, .spec/prds/web-client/10-technical-requirements/04-api-design.md, .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md, .spec/prds/web-client/10-technical-requirements/10-routing.md, .spec/prds/web-client/11-e2e-testing-criteria.md#uc-read-01

**Success state:** The built public Worker renders the real origin markdown at `/d/[token]` and returns the existing withdrawn page for an absent or revoked document.

## Acceptance criteria

### AC-1: The Server Component renders the seeded document body instead of `Untitled` and exposes five image elements in the response. [PRIMARY]

- **GIVEN:** Postgres contains `share-e2e-figures` and the real Hono origin returns its JSON markdown representation.
- **WHEN:** An anonymous browser requests the built Worker route `/d/share-e2e-figures`.
- **THEN:** The Server Component renders the seeded document body instead of `Untitled` and exposes five image elements in the response.
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** built vinext Worker -> CF Access origin client -> real Hono -> real Postgres
- **TDD_STATE:** `none`
- **VERIFY:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-reader-page.spec.ts --grep 'renders seeded origin document'`

#### Scenario contract

```json
{
  "id": "SC-WEB-004-1",
  "test_tier": "e2e",
  "primary": true,
  "verification_service": "built vinext Worker -> CF Access origin client -> real Hono -> real Postgres",
  "topology": "single-node",
  "start_ref": "public_reader_figures",
  "negative_control": {
    "would_fail_if": [
      "the origin client is disconnected",
      "getPublicDocument remains a hardcoded stub",
      "the Worker serves an empty static shell"
    ]
  },
  "evidence": {
    "artifact_type": "screenshot",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "public_reader_figures",
      "action": {
        "actor": "test operator",
        "steps": [
          "Open `/d/share-e2e-figures` anonymously through the built Worker.",
          "Capture the real origin JSON title and content.",
          "Compare the server-rendered heading, article body, and image count with that origin response."
        ]
      },
      "end_state": {
        "must_observe": [
          "Rendered `img` element count equals `5`.",
          "Rendered `h1.textContent === origin.title` and `article.textContent` contains `origin.content`.",
          "The empty-state literal `This document has no content yet.` occurs exactly `0` times."
        ],
        "must_not_observe": [
          "The heading is not empty (`h1.textContent !== \"\"`).",
          "No `0 image` start state or client-side loading shell remains.",
          "The fallback literal `Untitled` is absent."
        ]
      }
    }
  ]
}
```

### AC-2: Publisher matches the origin HTML footer identity; other provenance fields come from origin data. [PRIMARY]

- **GIVEN:** The real origin returns metadata and markdown for `share-e2e-figures`.
- **WHEN:** The public page maps the origin response into PublicReaderScreen.
- **THEN:** Publisher matches the origin HTML footer identity ("Shared from Holocron"); publication time, category, reading time, word count, markdown, and `/d/<token>/assets` base are populated from origin data rather than fabricated defaults.
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** built vinext Worker -> real Hono -> real Postgres
- **TDD_STATE:** `none`
- **VERIFY:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-reader-page.spec.ts --grep 'maps origin metadata and asset base'`

#### Scenario contract

```json
{
  "id": "SC-WEB-004-2",
  "test_tier": "e2e",
  "primary": true,
  "verification_service": "built vinext Worker -> real Hono -> real Postgres",
  "topology": "single-node",
  "start_ref": "public_reader_figures",
  "negative_control": {
    "would_fail_if": [
      "origin JSON is replaced by an empty mock response",
      "assetBase is disconnected from the share token",
      "static default provenance values replace origin fields"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "public_reader_figures",
      "action": {
        "actor": "test operator",
        "steps": [
          "Load `/d/share-e2e-figures` through the built Worker.",
          "Read provenance fields from the real origin JSON.",
          "Compare rendered provenance and asset request URLs with the origin fields."
        ]
      },
      "end_state": {
        "must_observe": [
          "Rendered `publisher` equals the origin HTML footer identity (`Shared from Holocron`); `publishedAt` and `category` match origin `date`/`createdAt` and `category`.",
          "Rendered `readingTime === origin.readingTime` and `wordCount === origin.wordCount`.",
          "Local asset request prefix equals `/d/share-e2e-figures/assets/` and request count equals `3`."
        ],
        "must_not_observe": [
          "No empty provenance value (`publisher:\"\"`) is rendered.",
          "No `0 asset requests` start state is accepted.",
          "No request path starts with `/blobs/`."
        ]
      }
    }
  ]
}
```

### AC-3: The actual origin body renders once and the renderer invents no figures. [PRIMARY]

- **GIVEN:** A real seeded public document contains no image markdown.
- **WHEN:** An anonymous request reaches `/d/share-e2e-plain` through the built Worker.
- **THEN:** The actual origin body renders once and the renderer invents no figures.
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** built vinext Worker -> real Hono -> real Postgres
- **TDD_STATE:** `none`
- **VERIFY:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-reader-page.spec.ts --grep 'renders plain origin document without invented figures'`

#### Scenario contract

```json
{
  "id": "SC-WEB-004-3",
  "test_tier": "e2e",
  "primary": true,
  "verification_service": "built vinext Worker -> real Hono -> real Postgres",
  "topology": "single-node",
  "start_ref": "public_reader_plain",
  "negative_control": {
    "would_fail_if": [
      "the plain page is replaced by the figures fixture stub",
      "a static fixture replaces origin content",
      "the renderer injects synthetic placeholder images"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "public_reader_plain",
      "action": {
        "actor": "test operator",
        "steps": [
          "Fetch `/d/share-e2e-plain` through the built Worker.",
          "Capture the real origin JSON content.",
          "Count origin-body occurrences and rendered images."
        ]
      },
      "end_state": {
        "must_observe": [
          "Rendered occurrence count for `origin.content` equals `1`.",
          "Rendered `img` element count equals `0`.",
          "Worker response status equals `200`."
        ],
        "must_not_observe": [
          "The article is not empty (`article.textContent !== \"\"`).",
          "No copied figures document or placeholder image is present.",
          "No `0 body occurrences` start state is accepted."
        ]
      }
    }
  ]
}
```

### AC-4: The route calls `notFound()` and emits the existing calm withdrawn page with HTTP 404 rather than a stub, blank response, or server error. [PRIMARY]

- **GIVEN:** A token is valid in grammar but absent or the corresponding document is no longer public in real Postgres.
- **WHEN:** The Worker requests the origin for that token.
- **THEN:** The route calls `notFound()` and emits the existing calm withdrawn page with HTTP 404 rather than a stub, blank response, or server error.
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** built vinext Worker -> real Hono -> real Postgres
- **TDD_STATE:** `none`
- **VERIFY:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-reader-page.spec.ts --grep 'maps absent origin document to withdrawn 404'`

#### Scenario contract

```json
{
  "id": "SC-WEB-004-4",
  "test_tier": "e2e",
  "primary": true,
  "verification_service": "built vinext Worker -> real Hono -> real Postgres",
  "topology": "single-node",
  "start_ref": "unminted_token",
  "negative_control": {
    "would_fail_if": [
      "the absent lookup is replaced by a stubbed HTTP 200",
      "the origin 404 is disconnected from notFound",
      "the old static document bypasses origin lookup"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "unminted_token",
      "action": {
        "actor": "test operator",
        "steps": [
          "Request `/d/share-e2e-neverminted` anonymously.",
          "Capture raw status and withdrawn-state text.",
          "Inspect the body for stale content, auth prompts, and stack traces."
        ]
      },
      "end_state": {
        "must_observe": [
          "Worker response status equals `404`.",
          "The body contains exactly `1` occurrence of `This document is no longer shared.`."
        ],
        "must_not_observe": [
          "The response body is not empty (`body.length !== 0`).",
          "No `Untitled`, sign-in prompt, or stack trace is rendered.",
          "No success status `200` is observed."
        ]
      }
    }
  ]
}
```

## Test criteria

| ID | Maps to | Boolean criterion | Verify |
|---|---|---|---|
| TC-1 | AC-1 | The real Worker response for the seeded figures document contains five rendered image elements and no stub copy. | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-reader-page.spec.ts --grep 'renders seeded origin document'` |
| TC-2 | AC-2 | Metadata and local asset URLs observed in the browser come from the real origin document. | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-reader-page.spec.ts --grep 'maps origin metadata and asset base'` |
| TC-3 | AC-3 | The seeded plain document renders its real body with zero image elements. | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-reader-page.spec.ts --grep 'plain origin document'` |
| TC-4 | AC-4 | An unminted valid token returns the existing withdrawn state at HTTP 404. | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-reader-page.spec.ts --grep 'withdrawn 404'` |

## Reading list

1. packages/web/app/(public)/d/[token]/page.tsx [PRIMARY PATTERN]
2. packages/web/components/screens/PublicReaderScreen.tsx
3. packages/web/lib/public-reader/origin.ts
4. packages/web/app/(public)/d/[token]/not-found.tsx
5. .spec/prds/web-client/10-technical-requirements/10-routing.md

## Guardrails

### WRITE-ALLOWED

- packages/web/app/(public)/d/[token]/page.tsx
- packages/web/e2e/public-reader-page.spec.ts

### WRITE-PROHIBITED

- All files not explicitly listed in guardrails.write_allowed.

## Code pattern and design

No separate visual-design change is assigned to this task. Preserve the referenced public-reader design and task constraints.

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

- **Implementer:** `nextjs-implementer`
- **Planner provenance:** `nextjs-planner`
- **Rationale:** This assignment is the specialist proposal recorded for WEB-004.
- **Reviewer:** Use the matching project-local reviewer; use `security-reviewer` for security-boundary changes.

## Evidence gates

- **AC-1:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-reader-page.spec.ts --grep 'renders seeded origin document'`
- **AC-2:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-reader-page.spec.ts --grep 'maps origin metadata and asset base'`
- **AC-3:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-reader-page.spec.ts --grep 'renders plain origin document without invented figures'`
- **AC-4:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-reader-page.spec.ts --grep 'maps absent origin document to withdrawn 404'`
- **Gate 1:** `Record RED failure for each AC against the hardcoded page stub or disconnected origin.` — Command exits 0 and proves its named real-service path.
- **Gate 2:** `Run the four real-service Playwright cases against a built Worker, Hono, and seeded Postgres.` — Command exits 0 and proves its named real-service path.
- **Gate 3:** `pnpm --filter @holocron/web typecheck` — Command exits 0 and proves its named real-service path.
- **Gate 4:** `pnpm --filter @holocron/web lint` — Command exits 0 and proves its named real-service path.
- **Gate 5:** `git diff --name-only must be a subset of allowed_files.` — Command exits 0 and proves its named real-service path.
- **Gate 6:** `python3 ~/Projects/brain/tools/validate_scenario.py < WEB-004 contract JSON` — Command exits 0 and proves its named real-service path.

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

- None.

## Notes

### PRD references

- .spec/prds/web-client/06-uc-read.md#uc-read-01
- .spec/prds/web-client/06-uc-read.md#uc-read-05
- .spec/prds/web-client/10-technical-requirements/04-api-design.md
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md
- .spec/prds/web-client/10-technical-requirements/10-routing.md
- .spec/prds/web-client/11-e2e-testing-criteria.md#uc-read-01

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "WEB-004",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "public_reader_figures": {
      "seed_method": "migration_fixture",
      "records": [
        "Postgres document `share-e2e-figures`",
        "five markdown image nodes returned by real Hono JSON origin",
        "three document-local asset references"
      ],
      "description": "A real public seeded document whose origin JSON is transformed into the existing PublicReaderScreen props."
    },
    "public_reader_plain": {
      "seed_method": "migration_fixture",
      "records": [
        "Postgres document `share-e2e-plain`"
      ],
      "description": "A real public document with no image markdown."
    },
    "unminted_token": {
      "seed_method": "cli",
      "records": [
        "`share-e2e-neverminted`"
      ],
      "description": "A syntactically valid but absent token."
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "The Server Component renders the seeded document body instead of `Untitled` and exposes five image elements in the response.",
      "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-reader-page.spec.ts --grep 'renders seeded origin document'",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-004-1",
        "test_tier": "e2e",
        "primary": true,
        "verification_service": "built vinext Worker -> CF Access origin client -> real Hono -> real Postgres",
        "topology": "single-node",
        "start_ref": "public_reader_figures",
        "negative_control": {
          "would_fail_if": [
            "the origin client is disconnected",
            "getPublicDocument remains a hardcoded stub",
            "the Worker serves an empty static shell"
          ]
        },
        "evidence": {
          "artifact_type": "screenshot",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "public_reader_figures",
            "action": {
              "actor": "test operator",
              "steps": [
                "Open `/d/share-e2e-figures` anonymously through the built Worker.",
                "Capture the real origin JSON title and content.",
                "Compare the server-rendered heading, article body, and image count with that origin response."
              ]
            },
            "end_state": {
              "must_observe": [
                "Rendered `img` element count equals `5`.",
                "Rendered `h1.textContent === origin.title` and `article.textContent` contains `origin.content`.",
                "The empty-state literal `This document has no content yet.` occurs exactly `0` times."
              ],
              "must_not_observe": [
                "The heading is not empty (`h1.textContent !== \"\"`).",
                "No `0 image` start state or client-side loading shell remains.",
                "The fallback literal `Untitled` is absent."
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
      "description": "Publisher matches the origin HTML footer identity (Shared from Holocron); other provenance fields come from origin data rather than fabricated defaults.",
      "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-reader-page.spec.ts --grep 'maps origin metadata and asset base'",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-004-2",
        "test_tier": "e2e",
        "primary": true,
        "verification_service": "built vinext Worker -> real Hono -> real Postgres",
        "topology": "single-node",
        "start_ref": "public_reader_figures",
        "negative_control": {
          "would_fail_if": [
            "origin JSON is replaced by an empty mock response",
            "assetBase is disconnected from the share token",
            "static default provenance values replace origin fields"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "public_reader_figures",
            "action": {
              "actor": "test operator",
              "steps": [
                "Load `/d/share-e2e-figures` through the built Worker.",
                "Read provenance fields from the real origin JSON.",
                "Compare rendered provenance and asset request URLs with the origin fields."
              ]
            },
            "end_state": {
              "must_observe": [
                "Rendered `publisher` equals the origin HTML footer identity (`Shared from Holocron`); `publishedAt` and `category` match origin `date`/`createdAt` and `category`.",
                "Rendered `readingTime === origin.readingTime` and `wordCount === origin.wordCount`.",
                "Local asset request prefix equals `/d/share-e2e-figures/assets/` and request count equals `3`."
              ],
              "must_not_observe": [
                "No empty provenance value (`publisher:\"\"`) is rendered.",
                "No `0 asset requests` start state is accepted.",
                "No request path starts with `/blobs/`."
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "The actual origin body renders once and the renderer invents no figures.",
      "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-reader-page.spec.ts --grep 'renders plain origin document without invented figures'",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-004-3",
        "test_tier": "e2e",
        "primary": true,
        "verification_service": "built vinext Worker -> real Hono -> real Postgres",
        "topology": "single-node",
        "start_ref": "public_reader_plain",
        "negative_control": {
          "would_fail_if": [
            "the plain page is replaced by the figures fixture stub",
            "a static fixture replaces origin content",
            "the renderer injects synthetic placeholder images"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "public_reader_plain",
            "action": {
              "actor": "test operator",
              "steps": [
                "Fetch `/d/share-e2e-plain` through the built Worker.",
                "Capture the real origin JSON content.",
                "Count origin-body occurrences and rendered images."
              ]
            },
            "end_state": {
              "must_observe": [
                "Rendered occurrence count for `origin.content` equals `1`.",
                "Rendered `img` element count equals `0`.",
                "Worker response status equals `200`."
              ],
              "must_not_observe": [
                "The article is not empty (`article.textContent !== \"\"`).",
                "No copied figures document or placeholder image is present.",
                "No `0 body occurrences` start state is accepted."
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "The route calls `notFound()` and emits the existing calm withdrawn page with HTTP 404 rather than a stub, blank response, or server error.",
      "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-reader-page.spec.ts --grep 'maps absent origin document to withdrawn 404'",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-004-4",
        "test_tier": "e2e",
        "primary": true,
        "verification_service": "built vinext Worker -> real Hono -> real Postgres",
        "topology": "single-node",
        "start_ref": "unminted_token",
        "negative_control": {
          "would_fail_if": [
            "the absent lookup is replaced by a stubbed HTTP 200",
            "the origin 404 is disconnected from notFound",
            "the old static document bypasses origin lookup"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "unminted_token",
            "action": {
              "actor": "test operator",
              "steps": [
                "Request `/d/share-e2e-neverminted` anonymously.",
                "Capture raw status and withdrawn-state text.",
                "Inspect the body for stale content, auth prompts, and stack traces."
              ]
            },
            "end_state": {
              "must_observe": [
                "Worker response status equals `404`.",
                "The body contains exactly `1` occurrence of `This document is no longer shared.`."
              ],
              "must_not_observe": [
                "The response body is not empty (`body.length !== 0`).",
                "No `Untitled`, sign-in prompt, or stack trace is rendered.",
                "No success status `200` is observed."
              ]
            }
          }
        ]
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "primary": false,
      "description": "The real Worker response for the seeded figures document contains five rendered image elements and no stub copy.",
      "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-reader-page.spec.ts --grep 'renders seeded origin document'",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "Metadata and local asset URLs observed in the browser come from the real origin document.",
      "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-reader-page.spec.ts --grep 'maps origin metadata and asset base'",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "The seeded plain document renders its real body with zero image elements.",
      "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-reader-page.spec.ts --grep 'plain origin document'",
      "maps_to_ac": "AC-3"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "primary": false,
      "description": "An unminted valid token returns the existing withdrawn state at HTTP 404.",
      "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-reader-page.spec.ts --grep 'withdrawn 404'",
      "maps_to_ac": "AC-4"
    }
  ]
}
-->

</details>
