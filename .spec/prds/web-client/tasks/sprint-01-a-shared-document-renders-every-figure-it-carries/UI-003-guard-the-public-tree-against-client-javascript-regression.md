# Task UI-003: Guard the public tree against client-JavaScript regression
> Status: 🟡 In Progress
> Updated: 2026-09-01T08:59:00Z

## What this does

The public reader stays server-rendered: only its required error boundary may declare `use client`, no loading boundary is introduced, and the seeded five-figure document remains usable with browser JavaScript disabled.

## Why

Make the zero-client-JavaScript public-reader boundary executable so a future shadcn or AI Elements import cannot silently hydrate `/d/[token]`.

## How to verify

`pnpm e2e:web -- --grep public-reader-server-only`

## Scope

- packages/web/scripts/verify-public-tree.mjs
- packages/web/e2e/public-reader-server-only.spec.ts
- packages/web/package.json

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 01](./SPRINT.md)
> Status: Backlog
> Assignee: `shadcn-ai-elements-implementer`
> Priority: Not specified
> Points: 2
> Wave: D
> Task type: FEATURE
> Proposed by: `shadcn-ai-elements-planner`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Runtime commands

- **Test:** `pnpm e2e:web -- --grep public-reader-server-only`
- **Typecheck:** `pnpm --filter @holocron/web typecheck`
- **Lint:** `See Evidence Gates.`

## Outcome

The public reader stays server-rendered: only its required error boundary may declare `use client`, no loading boundary is introduced, and the seeded five-figure document remains usable with browser JavaScript disabled.

## Critical constraints

- Do not import shadcn/ui or AI Elements from an npm component package. They are copied source in `components/ui/**`, and neither client-tainted tree may be composed into the public reader.
- Do not solve unavailable images with `onError`, hooks, Suspense, a client wrapper, or a loading state. CSS and native HTML remain the public-reader mechanism.
- The only permitted `use client` file beneath `packages/web/app/(public)` is `d/[token]/error.tsx`; do not add exceptions, allowlists, snapshots, skips, or fixture-only bypasses.
- Every browser assertion must use the real vinext Worker, real Hono origin, real seeded Postgres data, and installed Playwright browser. No mocked page, response, fetch, image, worker, or fake-success test path.
- Do not deploy, change Cloudflare bindings, or modify the public page, document renderer, figure treatment, origin access, or asset route owned by other tasks.

## Done when

- [ ] AC-1: GIVEN the real seeded stack is cold-booted through the e2e harness WHEN a Chromium browser has JavaScript disabled and opens `/d/share-e2e-figures` THEN the response renders five loaded document figures and reports no page error.
- [ ] AC-2: GIVEN the actual public source tree WHEN the deterministic guard runs THEN `error.tsx` is its only `use client` declaration and no other file creates a client exception.
- [ ] AC-3: GIVEN the public source tree WHEN the deterministic guard runs THEN no `loading.tsx` exists under `app/(public)/d/[token]` and the document path adds no Suspense-loading boundary.
- [ ] AC-4: GIVEN the real local Worker response WHEN an anonymous non-browser client fetches the public reader HTML THEN the server response already contains five `<img>` elements, proving figures are not injected after hydration.
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Specification

**Objective:** Make the zero-client-JavaScript public-reader boundary executable so a future shadcn or AI Elements import cannot silently hydrate `/d/[token]`.

**Success state:** The public reader stays server-rendered: only its required error boundary may declare `use client`, no loading boundary is introduced, and the seeded five-figure document remains usable with browser JavaScript disabled.

## Acceptance criteria

### AC-1: GIVEN the real seeded stack is cold-booted through the e2e harness WHEN a Chromium browser has JavaScript disabled and opens `/d/share-e2e-figures` THEN the response renders five loaded document figures and reports no page error. [PRIMARY]

- **GIVEN:** the real seeded stack is cold-booted through the e2e harness
- **WHEN:** a Chromium browser has JavaScript disabled and opens `/d/share-e2e-figures`
- **THEN:** the response renders five loaded document figures and reports no page error.
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** real Playwright Chromium, local vinext workerd, real Hono origin, and seeded Postgres
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm e2e:web -- --grep public-reader-server-only`

#### Scenario contract

```json
{
  "id": "SC-UI-003-1",
  "use_case_ref": "UC-READ-01",
  "ac_ref": "AC-1",
  "primary": true,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "real Playwright Chromium, local vinext workerd, real Hono origin, and seeded Postgres",
  "cases": [
    {
      "start_ref": "seeded_public_reader",
      "action": {
        "actor": "anonymous_reader",
        "steps": [
          "`pnpm e2e:web -- --grep public-reader-server-only`",
          "The Playwright scenario creates a JavaScript-disabled browser context and navigates to `http://127.0.0.1:8788/d/share-e2e-figures`."
        ]
      },
      "end_state": {
        "must_observe": [
          "`status: 200`",
          "`figure_count: 5`",
          "`loaded_image_count: 5`",
          "`page_errors: 0`"
        ],
        "must_not_observe": [
          "`figure_count: 0`",
          "`loaded_image_count: 0`",
          "`response_img_count: 0`",
          "`login required`",
          "`image unavailable`",
          "`JavaScript disabled fallback`",
          "`page_errors: 1`"
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "the seeded Worker returns an empty or static placeholder response with zero figure and image anchors",
      "the public reader moves figure rendering into a client component and the JavaScript-disabled context cannot load its five real images",
      "a mocked, stubbed, or disconnected origin replaces the real seeded Hono-to-Postgres path"
    ]
  },
  "evidence": {
    "artifact_type": "playwright_report",
    "required_capture": true
  },
  "topology": "single-node"
}
```

### AC-2: GIVEN the actual public source tree WHEN the deterministic guard runs THEN `error.tsx` is its only `use client` declaration and no other file creates a client exception.

- **GIVEN:** the actual public source tree
- **WHEN:** the deterministic guard runs
- **THEN:** `error.tsx` is its only `use client` declaration and no other file creates a client exception.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** repository public-tree guard plus the real built Worker
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm --filter @holocron/web verify:public-tree`

#### Scenario contract

```json
{
  "id": "SC-UI-003-2",
  "use_case_ref": "UC-READ-01",
  "ac_ref": "AC-2",
  "primary": false,
  "tier": "source_and_runtime",
  "test_tier": "integration",
  "verification_service": "repository public-tree guard plus the real built Worker",
  "cases": [
    {
      "start_ref": "seeded_public_reader",
      "action": {
        "actor": "ci_runner",
        "steps": [
          "`pnpm seed:e2e --json` reports the fixture anchors `documents: 17`, `document_assets: 3`, and `share-e2e-figures`.",
          "`pnpm --filter @holocron/web verify:public-tree`",
          "`pnpm --filter @holocron/web build:worker`",
          "`pnpm e2e:web -- --grep public-reader-server-only`"
        ]
      },
      "end_state": {
        "must_observe": [
          "`allowed_client_files: 1`",
          "`packages/web/app/(public)/d/[token]/error.tsx`",
          "`public-reader-server-only: passed`"
        ],
        "must_not_observe": [
          "`allowed_client_files: 0`",
          "`allowed_client_files: 2`",
          "`unexpected client file`",
          "`use client violation`",
          "`skipped`"
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "an owned RED control adds `app/(public)/__ui003-red-marker.tsx` containing `use client`, and `verify:public-tree` does not exit non-zero before that marker is removed",
      "the exception list grows beyond `app/(public)/d/[token]/error.tsx` and is hidden by a static allowlist, mock, or stubbed guard result",
      "the source-only guard passes while the seeded Worker test is disconnected, skipped, or served by an empty static response"
    ]
  },
  "evidence": {
    "artifact_type": "stdout_and_playwright_report",
    "required_capture": true
  },
  "topology": "single-node"
}
```

### AC-3: GIVEN the public source tree WHEN the deterministic guard runs THEN no `loading.tsx` exists under `app/(public)/d/[token]` and the document path adds no Suspense-loading boundary.

- **GIVEN:** the public source tree
- **WHEN:** the deterministic guard runs
- **THEN:** no `loading.tsx` exists under `app/(public)/d/[token]` and the document path adds no Suspense-loading boundary.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** repository public-tree guard plus local vinext workerd
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm --filter @holocron/web verify:public-tree`

#### Scenario contract

```json
{
  "id": "SC-UI-003-3",
  "use_case_ref": "UC-READ-01",
  "ac_ref": "AC-3",
  "primary": false,
  "tier": "source_and_runtime",
  "test_tier": "integration",
  "verification_service": "repository public-tree guard plus local vinext workerd",
  "cases": [
    {
      "start_ref": "seeded_public_reader",
      "action": {
        "actor": "ci_runner",
        "steps": [
          "`pnpm seed:e2e --json` reports the fixture anchors `documents: 17`, `document_assets: 3`, and `share-e2e-figures`.",
          "`pnpm --filter @holocron/web verify:public-tree`",
          "`pnpm --filter @holocron/web build:worker`",
          "`pnpm e2e:web -- --grep public-reader-server-only`"
        ]
      },
      "end_state": {
        "must_observe": [
          "`loading_boundaries: 0`",
          "`status: 200`",
          "`figure_count: 5`"
        ],
        "must_not_observe": [
          "`loading_boundaries: 1`",
          "`figure_count: 0`",
          "`loading.tsx found`",
          "`Suspense boundary found`",
          "`spinner`"
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "an owned RED control creates `app/(public)/d/[token]/loading.tsx`, and `verify:public-tree` does not exit non-zero before that file is removed",
      "a Suspense import or boundary is introduced in the guarded public route and a static/mock/stub guard report conceals it",
      "the verifier does not exercise the seeded Worker after checking the tree, or the Worker is disconnected and replaced with an empty response"
    ]
  },
  "evidence": {
    "artifact_type": "stdout_and_playwright_report",
    "required_capture": true
  },
  "topology": "single-node"
}
```

### AC-4: GIVEN the real local Worker response WHEN an anonymous non-browser client fetches the public reader HTML THEN the server response already contains five `<img>` elements, proving figures are not injected after hydration.

- **GIVEN:** the real local Worker response
- **WHEN:** an anonymous non-browser client fetches the public reader HTML
- **THEN:** the server response already contains five `<img>` elements, proving figures are not injected after hydration.
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** real vinext workerd, real Hono origin, and seeded Postgres
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm e2e:web -- --grep public-reader-server-only`

#### Scenario contract

```json
{
  "id": "SC-UI-003-4",
  "use_case_ref": "UC-READ-01",
  "ac_ref": "AC-4",
  "primary": false,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "real vinext workerd, real Hono origin, and seeded Postgres",
  "cases": [
    {
      "start_ref": "seeded_public_reader",
      "action": {
        "actor": "anonymous_reader",
        "steps": [
          "`pnpm e2e:web -- --grep public-reader-server-only`",
          "The Playwright scenario performs a real unauthenticated HTTP request to `http://127.0.0.1:8788/d/share-e2e-figures` and counts `<img>` elements in its response HTML before opening the page."
        ]
      },
      "end_state": {
        "must_observe": [
          "`status: 200`",
          "`response_img_count: 5`",
          "`browser_figure_count: 5`"
        ],
        "must_not_observe": [
          "`response_img_count: 0`",
          "`browser_figure_count: 0`",
          "`hydration required`"
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "the figures are rendered only after a client hydration path",
      "the public route returns a placeholder shell rather than server-rendered markup",
      "the response body comes from a mocked fetch or static fixture"
    ]
  },
  "evidence": {
    "artifact_type": "playwright_report",
    "required_capture": true
  },
  "topology": "single-node"
}
```

## Test criteria

| ID | Maps to | Boolean criterion | Verify |
|---|---|---|---|
| TC-1 | AC-1 | A JavaScript-disabled anonymous Chromium context renders five loaded figures with zero page errors through the real Worker. | `pnpm e2e:web -- --grep public-reader-server-only` |
| TC-2 | AC-2 | The deterministic guard permits only `app/(public)/d/[token]/error.tsx` to declare `use client`. | `pnpm --filter @holocron/web verify:public-tree` |
| TC-3 | AC-3 | The deterministic guard rejects a public document loading boundary or Suspense-loading boundary. | `pnpm --filter @holocron/web verify:public-tree` |
| TC-4 | AC-4 | The real Worker HTML contains five image elements before a browser executes JavaScript. | `pnpm e2e:web -- --grep public-reader-server-only` |

## Reading list

1. packages/web/app/(public)/d/[token]/page.tsx [PRIMARY PATTERN]
2. packages/web/app/(public)/d/[token]/error.tsx
3. packages/web/app/(public)/d/[token]/not-found.tsx
4. packages/web/components/screens/PublicReaderScreen.tsx
5. packages/web/components/organisms/DocumentBody.tsx
6. packages/web/components/molecules/Figure.tsx
7. .spec/prds/web-client/06-uc-read.md
8. .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md
9. .spec/prds/web-client/10-technical-requirements/10-routing.md
10. .spec/prds/web-client/11-e2e-testing-criteria.md
11. .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/SPRINT.md

## Guardrails

### WRITE-ALLOWED

- packages/web/scripts/verify-public-tree.mjs
- packages/web/e2e/public-reader-server-only.spec.ts
- packages/web/package.json

### WRITE-PROHIBITED

- packages/web/app/(public)/d/[token]/page.tsx
- packages/web/app/(public)/d/[token]/error.tsx
- packages/web/app/(public)/d/[token]/not-found.tsx
- packages/web/app/(public)/d/[token]/assets/[id]/route.ts
- packages/web/app/(public)/layout.tsx
- packages/web/components/screens/PublicReaderScreen.tsx
- packages/web/components/organisms/DocumentBody.tsx
- packages/web/components/molecules/Figure.tsx
- packages/web/components/ui/**
- packages/platform/**
- packages/web/playwright.config.ts
- packages/web/scripts/e2e-web.mjs
- Any file not explicitly listed in write_allowed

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

- **Implementer:** `shadcn-ai-elements-implementer`
- **Planner provenance:** `shadcn-ai-elements-planner`
- **Rationale:** This assignment is the specialist proposal recorded for UI-003.
- **Reviewer:** Use the matching project-local reviewer; use `security-reviewer` for security-boundary changes.

## Evidence gates

- **AC-1:** `pnpm e2e:web -- --grep public-reader-server-only`
- **AC-2:** `pnpm --filter @holocron/web verify:public-tree`
- **AC-3:** `pnpm --filter @holocron/web verify:public-tree`
- **AC-4:** `pnpm e2e:web -- --grep public-reader-server-only`
- **Gate 1:** `python3 /Users/justinrich/Projects/brain/tools/validate-scenario/validate_scenario.py .tmp/kb-sprint-tasks-plan/sprint-01-a-shared-document-renders-every-figure-it-carries/proposals/shadcn-ai-elements-planner.json` — Command exits 0 and proves its named real-service path.
- **Gate 2:** `pnpm --filter @holocron/web typecheck` — Command exits 0 and proves its named real-service path.
- **Gate 3:** `pnpm --filter @holocron/web verify:public-tree` — Command exits 0 and proves its named real-service path.
- **Gate 4:** `pnpm --filter @holocron/web build:worker` — Command exits 0 and proves its named real-service path.
- **Gate 5:** `pnpm e2e:web -- --grep public-reader-server-only` — Command exits 0 and proves its named real-service path.

The embedded scenario contract was validated during planning with `validate_scenario.py`; the durable task charter is validated with `~/Projects/brain/scripts/surface/surface charter validate <task-file>`.

## Review criteria

- Every AC has real RED evidence and independently reproducible GREEN evidence.
- Tests exercise the named real service and fail if that integration breaks.
- No core behavior is mocked, stubbed, skipped, or replaced with test-only instrumentation.
- The implementation stays within WRITE-ALLOWED and preserves every critical constraint.
- The reviewer records `APPROVED` or actionable `NEEDS_FIXES` findings tied to evidence.

## Dependencies

### Depends on

- WEB-001
- WEB-004
- WEB-006
- WEB-008
- WEB-009
- DESIGN-002

### Blocks

- None.

## Notes

### Boundary contracts

- `{"always":["Use the existing copied source and native HTML already selected for the public reader; this task adds a guard, not a replacement component tree.","Keep the browser scenario anonymous and make it run against the same Worker URL the public reader uses.","Capture red evidence by introducing a temporary, owned prohibited marker during the guard test, observing non-zero exit, then removing it before green verification."],"ask_first":["Adding an exception to the public-tree client boundary.","Changing Playwright harness ownership, its worker lifecycle, the public response contract, or Cloudflare deployment configuration.","Importing any shadcn or AI Elements source into the public reader."]}`

### Capabilities

- **CAP-EDGE-01** (preserves) — A real Worker returns all five figure elements before any browser JavaScript can run.
- **CAP-AUTH-02** (preserves) — An anonymous browser with JavaScript disabled renders the public document and its figures without a login-dependent client island.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "UI-003",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "seeded_public_reader": {
      "description": "A non-production Postgres instance seeded with the repository's real e2e seeder, a real Hono origin on port 4111, and the vinext artifact served by `wrangler dev --local` on port 8788.",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --json` reports `documents: 17` and `document_assets: 3`",
        "`share-e2e-figures` resolves through the real public-reader origin path",
        "the Worker URL is `http://127.0.0.1:8788/d/share-e2e-figures`"
      ]
    },
    "public_source_tree": {
      "description": "The repository's actual `packages/web/app/(public)` subtree after all Sprint 01 public-reader work is present.",
      "seed_method": "repository_checkout",
      "records": [
        "`d/[token]/error.tsx` is the sole permitted error-boundary client file",
        "the public document route contains no `loading.tsx`"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the real seeded stack is cold-booted through the e2e harness WHEN a Chromium browser has JavaScript disabled and opens `/d/share-e2e-figures` THEN the response renders five loaded document figures and reports no page error.",
      "verify": "pnpm e2e:web -- --grep public-reader-server-only",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-UI-003-1",
        "use_case_ref": "UC-READ-01",
        "ac_ref": "AC-1",
        "primary": true,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "real Playwright Chromium, local vinext workerd, real Hono origin, and seeded Postgres",
        "cases": [
          {
            "start_ref": "seeded_public_reader",
            "action": {
              "actor": "anonymous_reader",
              "steps": [
                "`pnpm e2e:web -- --grep public-reader-server-only`",
                "The Playwright scenario creates a JavaScript-disabled browser context and navigates to `http://127.0.0.1:8788/d/share-e2e-figures`."
              ]
            },
            "end_state": {
              "must_observe": [
                "`status: 200`",
                "`figure_count: 5`",
                "`loaded_image_count: 5`",
                "`page_errors: 0`"
              ],
              "must_not_observe": [
                "`figure_count: 0`",
                "`loaded_image_count: 0`",
                "`response_img_count: 0`",
                "`login required`",
                "`image unavailable`",
                "`JavaScript disabled fallback`",
                "`page_errors: 1`"
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "the seeded Worker returns an empty or static placeholder response with zero figure and image anchors",
            "the public reader moves figure rendering into a client component and the JavaScript-disabled context cannot load its five real images",
            "a mocked, stubbed, or disconnected origin replaces the real seeded Hono-to-Postgres path"
          ]
        },
        "evidence": {
          "artifact_type": "playwright_report",
          "required_capture": true
        },
        "topology": "single-node"
      }
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the actual public source tree WHEN the deterministic guard runs THEN `error.tsx` is its only `use client` declaration and no other file creates a client exception.",
      "verify": "pnpm --filter @holocron/web verify:public-tree",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-UI-003-2",
        "use_case_ref": "UC-READ-01",
        "ac_ref": "AC-2",
        "primary": false,
        "tier": "source_and_runtime",
        "test_tier": "integration",
        "verification_service": "repository public-tree guard plus the real built Worker",
        "cases": [
          {
            "start_ref": "seeded_public_reader",
            "action": {
              "actor": "ci_runner",
              "steps": [
                "`pnpm seed:e2e --json` reports the fixture anchors `documents: 17`, `document_assets: 3`, and `share-e2e-figures`.",
                "`pnpm --filter @holocron/web verify:public-tree`",
                "`pnpm --filter @holocron/web build:worker`",
                "`pnpm e2e:web -- --grep public-reader-server-only`"
              ]
            },
            "end_state": {
              "must_observe": [
                "`allowed_client_files: 1`",
                "`packages/web/app/(public)/d/[token]/error.tsx`",
                "`public-reader-server-only: passed`"
              ],
              "must_not_observe": [
                "`allowed_client_files: 0`",
                "`allowed_client_files: 2`",
                "`unexpected client file`",
                "`use client violation`",
                "`skipped`"
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "an owned RED control adds `app/(public)/__ui003-red-marker.tsx` containing `use client`, and `verify:public-tree` does not exit non-zero before that marker is removed",
            "the exception list grows beyond `app/(public)/d/[token]/error.tsx` and is hidden by a static allowlist, mock, or stubbed guard result",
            "the source-only guard passes while the seeded Worker test is disconnected, skipped, or served by an empty static response"
          ]
        },
        "evidence": {
          "artifact_type": "stdout_and_playwright_report",
          "required_capture": true
        },
        "topology": "single-node"
      }
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the public source tree WHEN the deterministic guard runs THEN no `loading.tsx` exists under `app/(public)/d/[token]` and the document path adds no Suspense-loading boundary.",
      "verify": "pnpm --filter @holocron/web verify:public-tree",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-UI-003-3",
        "use_case_ref": "UC-READ-01",
        "ac_ref": "AC-3",
        "primary": false,
        "tier": "source_and_runtime",
        "test_tier": "integration",
        "verification_service": "repository public-tree guard plus local vinext workerd",
        "cases": [
          {
            "start_ref": "seeded_public_reader",
            "action": {
              "actor": "ci_runner",
              "steps": [
                "`pnpm seed:e2e --json` reports the fixture anchors `documents: 17`, `document_assets: 3`, and `share-e2e-figures`.",
                "`pnpm --filter @holocron/web verify:public-tree`",
                "`pnpm --filter @holocron/web build:worker`",
                "`pnpm e2e:web -- --grep public-reader-server-only`"
              ]
            },
            "end_state": {
              "must_observe": [
                "`loading_boundaries: 0`",
                "`status: 200`",
                "`figure_count: 5`"
              ],
              "must_not_observe": [
                "`loading_boundaries: 1`",
                "`figure_count: 0`",
                "`loading.tsx found`",
                "`Suspense boundary found`",
                "`spinner`"
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "an owned RED control creates `app/(public)/d/[token]/loading.tsx`, and `verify:public-tree` does not exit non-zero before that file is removed",
            "a Suspense import or boundary is introduced in the guarded public route and a static/mock/stub guard report conceals it",
            "the verifier does not exercise the seeded Worker after checking the tree, or the Worker is disconnected and replaced with an empty response"
          ]
        },
        "evidence": {
          "artifact_type": "stdout_and_playwright_report",
          "required_capture": true
        },
        "topology": "single-node"
      }
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the real local Worker response WHEN an anonymous non-browser client fetches the public reader HTML THEN the server response already contains five `<img>` elements, proving figures are not injected after hydration.",
      "verify": "pnpm e2e:web -- --grep public-reader-server-only",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-UI-003-4",
        "use_case_ref": "UC-READ-01",
        "ac_ref": "AC-4",
        "primary": false,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "real vinext workerd, real Hono origin, and seeded Postgres",
        "cases": [
          {
            "start_ref": "seeded_public_reader",
            "action": {
              "actor": "anonymous_reader",
              "steps": [
                "`pnpm e2e:web -- --grep public-reader-server-only`",
                "The Playwright scenario performs a real unauthenticated HTTP request to `http://127.0.0.1:8788/d/share-e2e-figures` and counts `<img>` elements in its response HTML before opening the page."
              ]
            },
            "end_state": {
              "must_observe": [
                "`status: 200`",
                "`response_img_count: 5`",
                "`browser_figure_count: 5`"
              ],
              "must_not_observe": [
                "`response_img_count: 0`",
                "`browser_figure_count: 0`",
                "`hydration required`"
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "the figures are rendered only after a client hydration path",
            "the public route returns a placeholder shell rather than server-rendered markup",
            "the response body comes from a mocked fetch or static fixture"
          ]
        },
        "evidence": {
          "artifact_type": "playwright_report",
          "required_capture": true
        },
        "topology": "single-node"
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "primary": false,
      "description": "A JavaScript-disabled anonymous Chromium context renders five loaded figures with zero page errors through the real Worker.",
      "verify": "pnpm e2e:web -- --grep public-reader-server-only",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "The deterministic guard permits only `app/(public)/d/[token]/error.tsx` to declare `use client`.",
      "verify": "pnpm --filter @holocron/web verify:public-tree",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "The deterministic guard rejects a public document loading boundary or Suspense-loading boundary.",
      "verify": "pnpm --filter @holocron/web verify:public-tree",
      "maps_to_ac": "AC-3"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "primary": false,
      "description": "The real Worker HTML contains five image elements before a browser executes JavaScript.",
      "verify": "pnpm e2e:web -- --grep public-reader-server-only",
      "maps_to_ac": "AC-4"
    }
  ]
}
-->

</details>
