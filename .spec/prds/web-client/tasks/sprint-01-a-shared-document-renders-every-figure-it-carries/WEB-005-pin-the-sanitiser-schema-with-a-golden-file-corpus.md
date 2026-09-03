# Task WEB-005: Pin the sanitiser schema with a golden-file corpus
> Status: ✅ Completed
> Completed: 2026-09-02T02:24:56Z

## What this does

A real Worker-backed golden corpus locks DocumentBody's safe markdown shape, asset rewriting, and figure metadata without introducing a second rewrite implementation.

## Why

PRD references: .spec/prds/web-client/06-uc-read.md#uc-read-01, .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md, .spec/prds/web-client/10-technical-requirements/08-technical-risks.md, .spec/prds/web-client/11-e2e-testing-criteria.md#uc-read-01

## How to verify

`E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'preserves safe image metadata'`

## Scope

- packages/web/components/organisms/DocumentBody.tsx
- packages/web/e2e/document-body-golden.spec.ts
- packages/web/e2e/golden/document-body/*.html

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

- **Test:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'preserves safe image metadata'`
- **Typecheck:** `pnpm --filter @holocron/web typecheck`
- **Lint:** `pnpm --filter @holocron/web lint`

## Outcome

A real Worker-backed golden corpus locks DocumentBody's safe markdown shape, asset rewriting, and figure metadata without introducing a second rewrite implementation.

## Critical constraints

- Do not create `rehypeAssetUrls` or any second image-rewrite pass; retain and pin the existing `resolveAssetSrc` behavior.
- Do not use JSDOM, mocked fetch, component-only renderers, fake origin JSON, or generic snapshot-only proof.
- The hostile corpus must be served from real non-production Postgres through Hono and the Worker.
- Do not loosen sanitisation to preserve a test payload.

## Done when

- [ ] AC-1: Golden output preserves safe image `src` and `alt`, caption text, and intrinsic decode dimensions. The sanitiser does not emit img `width`, `height`, or `title` attributes.
- [ ] AC-2: Unsafe script, event-handler, and javascript URL payloads are absent while safe document content remains visible.
- [ ] AC-3: Absolute URLs remain unchanged and relative sources become token-scoped `/d/share-e2e-figures/assets/<id>` requests.
- [ ] AC-4: Only the marked figure has `data-full-bleed`, its visible caption omits `#wide`, and unmarked figures remain inside the normal measure.
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Specification

**Objective:** PRD references: .spec/prds/web-client/06-uc-read.md#uc-read-01, .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md, .spec/prds/web-client/10-technical-requirements/08-technical-risks.md, .spec/prds/web-client/11-e2e-testing-criteria.md#uc-read-01

**Success state:** A real Worker-backed golden corpus locks DocumentBody's safe markdown shape, asset rewriting, and figure metadata without introducing a second rewrite implementation.

## Acceptance criteria

### AC-1: Golden output preserves safe image `src` and `alt`, caption text, and intrinsic decode dimensions. [PRIMARY]

- **GIVEN:** The seeded figures document reaches DocumentBody through the real Hono JSON origin.
- **WHEN:** The built Worker server-renders the public page.
- **THEN:** Golden output preserves safe image `src` and `alt`, caption text, and intrinsic decode dimensions. The golden file does not emit img `width`, `height`, or `title` attributes.
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** built vinext Worker -> real Hono -> real Postgres
- **TDD_STATE:** `none`
- **VERIFY:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'preserves safe image metadata'`

#### Scenario contract

```json
{
  "id": "SC-WEB-005-1",
  "test_tier": "e2e",
  "primary": true,
  "verification_service": "built vinext Worker -> real Hono -> real Postgres",
  "topology": "single-node",
  "start_ref": "golden_figures_document",
  "negative_control": {
    "would_fail_if": [
      "defaultSchema strips required attributes",
      "the document is rendered from a static snapshot stub",
      "image metadata is fabricated by a mock"
    ]
  },
  "evidence": {
    "artifact_type": "file_artifact",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "golden_figures_document",
      "action": {
        "actor": "test operator",
        "steps": [
          "Load the real seeded figures document through the Worker.",
          "Capture server-rendered article HTML.",
          "Compare count and safe image attributes with the approved golden."
        ]
      },
      "end_state": {
        "must_observe": [
          "Rendered `figure` count equals `5`.",
          "For all `5` images, `src !== \"\"` and `alt !== \"\"`.",
          "Golden comparison reports caption match plus intrinsic `width:match`/`height:match` for applicable images (decode dimensions, not img attributes)."
        ],
        "must_not_observe": [
          "No empty golden output (`html.length === 0`) is accepted.",
          "Literal markdown token `![` occurs `0` times.",
          "No image with `src:\"\"` is present."
        ]
      }
    }
  ]
}
```

### AC-2: Unsafe script, event-handler, and javascript URL payloads are absent while safe document content remains visible. [PRIMARY]

- **GIVEN:** A real published non-production document includes unsafe HTML and URL payloads alongside valid markdown.
- **WHEN:** The Worker renders it through the configured rehype sanitiser.
- **THEN:** Unsafe script, event-handler, and javascript URL payloads are absent while safe document content remains visible.
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** built vinext Worker -> real Hono -> real Postgres
- **TDD_STATE:** `none`
- **VERIFY:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'removes unsafe origin markdown'`

#### Scenario contract

```json
{
  "id": "SC-WEB-005-2",
  "test_tier": "e2e",
  "primary": true,
  "verification_service": "built vinext Worker -> real Hono -> real Postgres",
  "topology": "single-node",
  "start_ref": "golden_hostile_markdown",
  "negative_control": {
    "would_fail_if": [
      "rehype-sanitize is removed",
      "the real origin is disconnected and replaced by mock markdown",
      "the golden is replaced by an empty static response"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "golden_hostile_markdown",
      "action": {
        "actor": "test operator",
        "steps": [
          "Seed hostile markdown through the real migration fixture.",
          "Open it through the built Worker.",
          "Count safe output and scan raw HTML for unsafe payloads."
        ]
      },
      "end_state": {
        "must_observe": [
          "The safe seeded paragraph literal occurs exactly `1` time.",
          "Rendered safe `figure` count equals `1`.",
          "Worker response status equals `200`."
        ],
        "must_not_observe": [
          "The article is not empty (`article.textContent !== \"\"`).",
          "`<script`, `onerror=`, and `javascript:` each occur `0` times.",
          "No `0 safe paragraphs` start state is accepted."
        ]
      }
    }
  ]
}
```

### AC-3: Absolute URLs remain unchanged and relative sources become token-scoped `/d/share-e2e-figures/assets/<id>` requests. [PRIMARY]

- **GIVEN:** The figures document contains both absolute remote image URLs and document-relative asset identifiers.
- **WHEN:** DocumentBody resolves image sources during real Worker rendering.
- **THEN:** Absolute URLs remain unchanged and relative sources become token-scoped `/d/share-e2e-figures/assets/<id>` requests.
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** built vinext Worker -> real Hono -> real Postgres
- **TDD_STATE:** `none`
- **VERIFY:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'preserves remote and rewrites local image URLs'`

#### Scenario contract

```json
{
  "id": "SC-WEB-005-3",
  "test_tier": "e2e",
  "primary": true,
  "verification_service": "built vinext Worker -> real Hono -> real Postgres",
  "topology": "single-node",
  "start_ref": "golden_figures_document",
  "negative_control": {
    "would_fail_if": [
      "resolveAssetSrc is removed",
      "image sources are rewritten by a static stub",
      "relative assets are disconnected from the token route"
    ]
  },
  "evidence": {
    "artifact_type": "event_log",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "golden_figures_document",
      "action": {
        "actor": "test operator",
        "steps": [
          "Load the real figures document through the Worker.",
          "Collect every image request URL.",
          "Compare local and absolute URLs with origin markdown."
        ]
      },
      "end_state": {
        "must_observe": [
          "Token-scoped local request count equals `3`.",
          "Unchanged absolute `http` or `https` URL count equals `2`.",
          "Each local prefix equals `/d/share-e2e-figures/assets/`."
        ],
        "must_not_observe": [
          "No empty image source (`src:\"\"`) is rendered.",
          "Public `/blobs/` request count equals `0`.",
          "No `0 image requests` start state is accepted."
        ]
      }
    }
  ]
}
```

### AC-4: Only the marked figure has `data-full-bleed`, its visible caption omits `#wide`, and unmarked figures remain inside the normal measure. [PRIMARY]

- **GIVEN:** One real document uses the explicit `#wide` title marker and the plain fixture does not.
- **WHEN:** The built Worker renders both documents.
- **THEN:** Only the marked figure has `data-full-bleed`, its visible caption omits `#wide`, and unmarked figures remain inside the normal measure.
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** built vinext Worker -> real Hono -> real Postgres
- **TDD_STATE:** `none`
- **VERIFY:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'honors only explicit wide marker'`

#### Scenario contract

```json
{
  "id": "SC-WEB-005-4",
  "test_tier": "e2e",
  "primary": true,
  "verification_service": "built vinext Worker -> real Hono -> real Postgres",
  "topology": "single-node",
  "start_ref": "golden_figures_document",
  "negative_control": {
    "would_fail_if": [
      "explicit marker handling is disconnected",
      "full-bleed output is replaced by a static stub attribute",
      "the plain document is mocked with a marked figure"
    ]
  },
  "evidence": {
    "artifact_type": "screenshot",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "golden_figures_document",
      "action": {
        "actor": "test operator",
        "steps": [
          "Load the marked and plain documents through the Worker.",
          "Count `[data-full-bleed]` figures in each.",
          "Compare visible caption text with the title marker."
        ]
      },
      "end_state": {
        "must_observe": [
          "Marked document `[data-full-bleed]` count equals `1`.",
          "Plain document `[data-full-bleed]` count equals `0`.",
          "Visible `#wide` caption occurrence count equals `0`."
        ],
        "must_not_observe": [
          "No empty comparison run (`0 documents`) is accepted.",
          "No unmarked figure receives `data-full-bleed`.",
          "No heuristic full bleed or marker-dependent caption is rendered."
        ]
      }
    }
  ]
}
```

## Test criteria

| ID | Maps to | Boolean criterion | Verify |
|---|---|---|---|
| TC-1 | AC-1 | The real Worker-backed golden preserves safe image metadata required by the renderer. | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'preserves safe image metadata'` |
| TC-2 | AC-2 | Unsafe origin-served markdown cannot reach rendered public HTML. | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'removes unsafe origin markdown'` |
| TC-3 | AC-3 | Remote URLs remain remote and each seeded local image resolves through the token-scoped asset route. | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'preserves remote and rewrites local image URLs'` |
| TC-4 | AC-4 | Only the explicit marker controls full bleed and it never leaks into user-visible caption text. | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'honors only explicit wide marker'` |

## Reading list

1. packages/web/components/organisms/DocumentBody.tsx [PRIMARY PATTERN]
2. packages/web/components/molecules/Figure.tsx
3. packages/web/lib/document-sources.ts
4. .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md
5. .spec/prds/web-client/11-e2e-testing-criteria.md

## Guardrails

### WRITE-ALLOWED

- packages/web/components/organisms/DocumentBody.tsx
- packages/web/e2e/document-body-golden.spec.ts
- packages/web/e2e/golden/document-body/*.html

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
- **Rationale:** This assignment is the specialist proposal recorded for WEB-005.
- **Reviewer:** Use the matching project-local reviewer; use `security-reviewer` for security-boundary changes.

## Evidence gates

- **AC-1:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'preserves safe image metadata'`
- **AC-2:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'removes unsafe origin markdown'`
- **AC-3:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'preserves remote and rewrites local image URLs'`
- **AC-4:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'honors only explicit wide marker'`
- **Gate 1:** `Record RED output from the existing default sanitiser behavior before changing the schema or corpus.` — Command exits 0 and proves its named real-service path.
- **Gate 2:** `Run all corpus cases through Playwright against the built Worker, real Hono, and real Postgres.` — Command exits 0 and proves its named real-service path.
- **Gate 3:** `Compare checked-in golden artifacts to actual Worker HTML; do not snapshot component-only output.` — Command exits 0 and proves its named real-service path.
- **Gate 4:** `pnpm --filter @holocron/web typecheck` — Command exits 0 and proves its named real-service path.
- **Gate 5:** `pnpm --filter @holocron/web lint` — Command exits 0 and proves its named real-service path.
- **Gate 6:** `git diff --name-only must be a subset of allowed_files.` — Command exits 0 and proves its named real-service path.
- **Gate 7:** `python3 ~/Projects/brain/tools/validate_scenario.py < WEB-005 contract JSON` — Command exits 0 and proves its named real-service path.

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
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md
- .spec/prds/web-client/10-technical-requirements/08-technical-risks.md
- .spec/prds/web-client/11-e2e-testing-criteria.md#uc-read-01

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "WEB-005",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "golden_figures_document": {
      "seed_method": "migration_fixture",
      "records": [
        "real `share-e2e-figures` Postgres row",
        "remote image markdown",
        "three local asset markdown references",
        "wide figure marker"
      ],
      "description": "The real origin response captured through the built Worker, not a component fixture."
    },
    "golden_plain_document": {
      "seed_method": "migration_fixture",
      "records": [
        "real `share-e2e-plain` Postgres row"
      ],
      "description": "A document without local assets or wide-image marker."
    },
    "golden_hostile_markdown": {
      "seed_method": "migration_fixture",
      "records": [
        "published document containing script, event-handler, javascript URL, safe image attributes, and a local asset reference"
      ],
      "description": "A real origin-served negative corpus record; it is not an in-memory markdown fixture."
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "Golden output preserves safe image `src` and `alt`, caption text, and intrinsic decode dimensions. The sanitiser does not emit img `width`, `height`, or `title` attributes.",
      "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'preserves safe image metadata'",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-005-1",
        "test_tier": "e2e",
        "primary": true,
        "verification_service": "built vinext Worker -> real Hono -> real Postgres",
        "topology": "single-node",
        "start_ref": "golden_figures_document",
        "negative_control": {
          "would_fail_if": [
            "defaultSchema strips required attributes",
            "the document is rendered from a static snapshot stub",
            "image metadata is fabricated by a mock"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "golden_figures_document",
            "action": {
              "actor": "test operator",
              "steps": [
                "Load the real seeded figures document through the Worker.",
                "Capture server-rendered article HTML.",
                "Compare count and safe image attributes with the approved golden."
              ]
            },
            "end_state": {
              "must_observe": [
                "Rendered `figure` count equals `5`.",
                "For all `5` images, `src !== \"\"` and `alt !== \"\"`.",
                "Golden comparison reports caption match plus intrinsic `width:match`/`height:match` for applicable images (decode dimensions, not img attributes)."
              ],
              "must_not_observe": [
                "No empty golden output (`html.length === 0`) is accepted.",
                "Literal markdown token `![` occurs `0` times.",
                "No image with `src:\"\"` is present."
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
      "description": "Unsafe script, event-handler, and javascript URL payloads are absent while safe document content remains visible.",
      "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'removes unsafe origin markdown'",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-005-2",
        "test_tier": "e2e",
        "primary": true,
        "verification_service": "built vinext Worker -> real Hono -> real Postgres",
        "topology": "single-node",
        "start_ref": "golden_hostile_markdown",
        "negative_control": {
          "would_fail_if": [
            "rehype-sanitize is removed",
            "the real origin is disconnected and replaced by mock markdown",
            "the golden is replaced by an empty static response"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "golden_hostile_markdown",
            "action": {
              "actor": "test operator",
              "steps": [
                "Seed hostile markdown through the real migration fixture.",
                "Open it through the built Worker.",
                "Count safe output and scan raw HTML for unsafe payloads."
              ]
            },
            "end_state": {
              "must_observe": [
                "The safe seeded paragraph literal occurs exactly `1` time.",
                "Rendered safe `figure` count equals `1`.",
                "Worker response status equals `200`."
              ],
              "must_not_observe": [
                "The article is not empty (`article.textContent !== \"\"`).",
                "`<script`, `onerror=`, and `javascript:` each occur `0` times.",
                "No `0 safe paragraphs` start state is accepted."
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
      "description": "Absolute URLs remain unchanged and relative sources become token-scoped `/d/share-e2e-figures/assets/<id>` requests.",
      "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'preserves remote and rewrites local image URLs'",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-005-3",
        "test_tier": "e2e",
        "primary": true,
        "verification_service": "built vinext Worker -> real Hono -> real Postgres",
        "topology": "single-node",
        "start_ref": "golden_figures_document",
        "negative_control": {
          "would_fail_if": [
            "resolveAssetSrc is removed",
            "image sources are rewritten by a static stub",
            "relative assets are disconnected from the token route"
          ]
        },
        "evidence": {
          "artifact_type": "event_log",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "golden_figures_document",
            "action": {
              "actor": "test operator",
              "steps": [
                "Load the real figures document through the Worker.",
                "Collect every image request URL.",
                "Compare local and absolute URLs with origin markdown."
              ]
            },
            "end_state": {
              "must_observe": [
                "Token-scoped local request count equals `3`.",
                "Unchanged absolute `http` or `https` URL count equals `2`.",
                "Each local prefix equals `/d/share-e2e-figures/assets/`."
              ],
              "must_not_observe": [
                "No empty image source (`src:\"\"`) is rendered.",
                "Public `/blobs/` request count equals `0`.",
                "No `0 image requests` start state is accepted."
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
      "description": "Only the marked figure has `data-full-bleed`, its visible caption omits `#wide`, and unmarked figures remain inside the normal measure.",
      "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'honors only explicit wide marker'",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-005-4",
        "test_tier": "e2e",
        "primary": true,
        "verification_service": "built vinext Worker -> real Hono -> real Postgres",
        "topology": "single-node",
        "start_ref": "golden_figures_document",
        "negative_control": {
          "would_fail_if": [
            "explicit marker handling is disconnected",
            "full-bleed output is replaced by a static stub attribute",
            "the plain document is mocked with a marked figure"
          ]
        },
        "evidence": {
          "artifact_type": "screenshot",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "golden_figures_document",
            "action": {
              "actor": "test operator",
              "steps": [
                "Load the marked and plain documents through the Worker.",
                "Count `[data-full-bleed]` figures in each.",
                "Compare visible caption text with the title marker."
              ]
            },
            "end_state": {
              "must_observe": [
                "Marked document `[data-full-bleed]` count equals `1`.",
                "Plain document `[data-full-bleed]` count equals `0`.",
                "Visible `#wide` caption occurrence count equals `0`."
              ],
              "must_not_observe": [
                "No empty comparison run (`0 documents`) is accepted.",
                "No unmarked figure receives `data-full-bleed`.",
                "No heuristic full bleed or marker-dependent caption is rendered."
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
      "description": "The real Worker-backed golden preserves safe image metadata required by the renderer.",
      "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'preserves safe image metadata'",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "Unsafe origin-served markdown cannot reach rendered public HTML.",
      "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'removes unsafe origin markdown'",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "Remote URLs remain remote and each seeded local image resolves through the token-scoped asset route.",
      "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'preserves remote and rewrites local image URLs'",
      "maps_to_ac": "AC-3"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "primary": false,
      "description": "Only the explicit marker controls full bleed and it never leaks into user-visible caption text.",
      "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'honors only explicit wide marker'",
      "maps_to_ac": "AC-4"
    }
  ]
}
-->

</details>
