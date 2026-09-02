# Task DESIGN-002: Figure treatment: contain never cover, three-tier captions, unavailable fallback
> Status: ✅ Completed
> Completed: 2026-09-02T02:24:54Z

## What this does

The built-worker page /d/share-e2e-figures shows five loaded, uncropped figures; exactly one authored wide figure carries data-full-bleed; captions retain authored meaning; a renamed real blob produces one unavailable frame while four figures remain loaded; and the native popover opens and closes without client JavaScript.

## Why

Correct the existing Figure image from cover to contain, expose its existing authored fullBleed state as a stable data attribute, and prove the already-built caption, unavailable, and native-popover behavior through the production public-reader route.

## How to verify

`pnpm e2e:web -- --grep "DESIGN-002 AC-1"`

## Scope

- packages/web/components/molecules/Figure.tsx (MODIFY)
- packages/web/e2e/figure-treatment.spec.ts (NEW)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 01](./SPRINT.md)
> Status: Backlog
> Assignee: `frontend-designer`
> Priority: P0
> Points: 3
> Wave: A
> Task type: FEATURE
> Proposed by: `frontend-designer`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Runtime commands

- **Test:** `pnpm e2e:web -- --grep "DESIGN-002"`
- **Typecheck:** `pnpm --filter @holocron/web typecheck`
- **Lint:** `pnpm --filter @holocron/web lint`

## Outcome

The built-worker page /d/share-e2e-figures shows five loaded, uncropped figures; exactly one authored wide figure carries data-full-bleed; captions retain authored meaning; a renamed real blob produces one unavailable frame while four figures remain loaded; and the native popover opens and closes without client JavaScript.

## Critical constraints

- MUST render every inline figure with computed object-fit contain and preserve its intrinsic aspect ratio.
- MUST emit data-full-bleed="true" only for the authored fullBleed figure so the sprint gate and reading-grid proof have a stable production selector.
- MUST preserve the existing caption tiers: title becomes caption while alt remains; alt-only becomes caption while image alt becomes empty; empty alt and no title produces no caption.
- MUST preserve the existing native popover enlargement and CSS-only unavailable state.
- NEVER add object-cover, a dimension heuristic, onError, use client, next/image, mocked image responses, skipped tests, or placeholder success.
- NEVER duplicate DocumentBody caption parsing, asset resolution, or #wide stripping.
- NEVER rewrite the already-built unavailable-state CSS unless real-browser evidence proves it fails.
- STRICTLY reuse existing paper, rule, typography, radius, gutter, and flow tokens.
- STRICTLY verify through the built vinext Worker, real Hono origin, real non-production Postgres, real blob filesystem, and a private Playwright browser.

## Done when

- [ ] AC-1: five images load, all five use computed object-fit contain, all five intrinsic-ratio deltas are below 0.02, and exactly one figure has data-full-bleed="true"
- [ ] AC-2: the page contains five figcaptions matching the seeded markdown and image alt attributes follow the title, alt-only, and empty-alt rules without duplicate spoken captions
- [ ] AC-3: one slot displays the literal (image unavailable) in document typography with its caption retained while the other four figures remain loaded
- [ ] AC-4: the full image enters and leaves :popover-open, and the public Figure source contains no onError or use client directive
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Specification

**Objective:** Correct the existing Figure image from cover to contain, expose its existing authored fullBleed state as a stable data attribute, and prove the already-built caption, unavailable, and native-popover behavior through the production public-reader route.

**Success state:** The built-worker page /d/share-e2e-figures shows five loaded, uncropped figures; exactly one authored wide figure carries data-full-bleed; captions preserve authored meaning; a renamed real blob produces one unavailable frame while four images remain loaded; and the native popover opens and closes without client JavaScript.

## Acceptance criteria

### AC-1: Every loaded figure is contained and the authored wide figure is marked [PRIMARY]

- **GIVEN:** the real seed CLI has created share-e2e-figures and pnpm e2e:web has cold-booted Postgres, the Hono origin, and the built vinext Worker
- **WHEN:** a private Chromium page opens /d/share-e2e-figures and inspects every image's computed object-fit, natural ratio, rendered ratio, and enclosing figure marker
- **THEN:** exactly five images load, all five use computed object-fit contain, every ratio delta is below 0.02, and exactly one figure has data-full-bleed="true"
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** built Cloudflare Worker plus real Hono origin, Postgres, blob filesystem, and Playwright Chromium
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm e2e:web -- --grep "DESIGN-002 AC-1"`

#### Scenario contract

```json
{
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "real local product stack",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "object-cover produces object_fit_mismatch_count greater than 0",
      "the authored marker is absent and full_bleed_marker_count=0",
      "empty static content produces image_count=0",
      "a stubbed image response hides natural_width_zero_count greater than 0"
    ]
  },
  "evidence": {
    "artifact_type": "screenshot",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "real_seeded_figure_page",
      "action": {
        "actor": "unauthenticated reader",
        "steps": [
          "cold-boot pnpm e2e:web",
          "open http://127.0.0.1:8788/d/share-e2e-figures in an empty browser context",
          "wait for all five real image responses",
          "read computed object-fit and compare natural and displayed aspect ratios",
          "count figure[data-full-bleed=\"true\"]"
        ]
      },
      "end_state": {
        "must_observe": [
          "image_count=5",
          "computed_contain_count=5",
          "ratio_pass_count=5",
          "max_ratio_delta_lt=0.02",
          "full_bleed_marker_count=1"
        ],
        "must_not_observe": [
          "image_count=0",
          "object_fit_mismatch_count greater than 0",
          "natural_width_zero_count greater than 0",
          "full_bleed_marker_count=0",
          "full_bleed_marker_count greater than 1"
        ]
      }
    }
  ],
  "id": "SC-DESIGN-002-1",
  "primary": true
}
```

### AC-2: Caption tiers retain authored meaning

- **GIVEN:** share-e2e-figures is returned by the real origin with its five authored markdown captions
- **WHEN:** the built Worker renders the markdown through DocumentBody and Figure
- **THEN:** the page contains five figcaptions matching the seeded markdown and image alt attributes follow the title, alt-only, and empty-alt rules without duplicate spoken captions
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** built Cloudflare Worker plus real Hono origin and Postgres
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm e2e:web -- --grep "DESIGN-002 AC-2"`

#### Scenario contract

```json
{
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "real local product stack",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "a static canned caption stub produces caption_match_count less than 5",
      "duplicated alt-only text produces duplicate_accessible_name_count=1",
      "a dropped caption produces figcaption_count=4"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "real_seeded_figure_page",
      "action": {
        "actor": "unauthenticated reader",
        "steps": [
          "fetch the real origin JSON to derive expected authored captions",
          "open the built-worker public page",
          "read every figure caption and img alt from the rendered DOM",
          "compare the rendered pairs with the PRD tier rules"
        ]
      },
      "end_state": {
        "must_observe": [
          "figure_count=5",
          "figcaption_count=5",
          "caption_match_count=5"
        ],
        "must_not_observe": [
          "caption_match_count=0",
          "duplicate_accessible_name_count=1",
          "caption_text_contains=\"#wide\""
        ]
      }
    }
  ],
  "id": "SC-DESIGN-002-2",
  "primary": false
}
```

### AC-3: A missing real blob shows the existing CSS unavailable state

- **GIVEN:** the real page has loaded five figures and one document_asset blob path has been resolved from the non-production database
- **WHEN:** the test renames that blob on the real filesystem, hard reloads the built-worker page, and restores the blob in a finally block
- **THEN:** one slot displays the literal (image unavailable) in document typography with its caption retained while the other four figures remain loaded
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** built Cloudflare Worker plus real database and blob filesystem
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm e2e:web -- --grep "DESIGN-002 AC-3"`

#### Scenario contract

```json
{
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "real local product stack and blob filesystem",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "removing the existing CSS fallback produces unavailable_text_count=0",
      "a mocked successful image response leaves loaded_image_count=5 after the blob rename",
      "hiding the whole figure produces retained_caption_count=0"
    ]
  },
  "evidence": {
    "artifact_type": "screenshot",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "real_seeded_figure_page",
      "action": {
        "actor": "test operator",
        "steps": [
          "resolve one seeded blob path through real Postgres",
          "rename only that blob",
          "hard reload the private browser page",
          "capture the unavailable slot",
          "restore the blob in finally"
        ]
      },
      "end_state": {
        "must_observe": [
          "unavailable_text=\"(image unavailable)\"",
          "unavailable_text_count=1",
          "loaded_image_count=4",
          "retained_caption_count=1"
        ],
        "must_not_observe": [
          "unavailable_text_count=0",
          "loaded_image_count=0",
          "retained_caption_count=0"
        ]
      }
    }
  ],
  "id": "SC-DESIGN-002-3",
  "primary": false
}
```

### AC-4: Native figure enlargement works without client state

- **GIVEN:** the real public page has rendered its five Figure instances
- **WHEN:** a reader activates the first figure's native popover trigger and then presses Escape
- **THEN:** the full image enters and leaves :popover-open, and the public Figure source contains no onError or use client directive
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** built Cloudflare Worker and Playwright Chromium native popover implementation
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm e2e:web -- --grep "DESIGN-002 AC-4" && ! rg -n "onError|^[[:space:]]*[\"']use client[\"']" packages/web/components/molecules/Figure.tsx`

#### Scenario contract

```json
{
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "real local product stack",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "a no-op trigger leaves open_popover_count=0",
      "removing the native popover breaks trigger_target_match_count",
      "a client-only handler cannot operate in the server-rendered route"
    ]
  },
  "evidence": {
    "artifact_type": "screenshot",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "real_seeded_figure_page",
      "action": {
        "actor": "unauthenticated reader",
        "steps": [
          "open the built-worker page",
          "activate the first figure button",
          "assert its referenced native popover matches :popover-open",
          "press Escape"
        ]
      },
      "end_state": {
        "must_observe": [
          "trigger_count=5",
          "open_popover_count_after_activation=1",
          "open_popover_count_after_escape=0"
        ],
        "must_not_observe": [
          "client_error_count greater than 0",
          "trigger_target_match_count=0",
          "open_popover_count_after_activation greater than 1"
        ]
      }
    }
  ],
  "id": "SC-DESIGN-002-4",
  "primary": false
}
```

## Test criteria

| ID | Maps to | Boolean criterion | Verify |
|---|---|---|---|
| TC-1 | AC-1 | All five real figures use computed contain semantics and preserve intrinsic ratios, and exactly one authored figure exposes the full-bleed marker. | `pnpm e2e:web -- --grep "DESIGN-002 AC-1"` |
| TC-2 | AC-2 | Rendered figure captions and alt attributes match the authored caption-tier contract. | `pnpm e2e:web -- --grep "DESIGN-002 AC-2"` |
| TC-3 | AC-3 | One missing real blob produces exactly one caption-preserving unavailable frame. | `pnpm e2e:web -- --grep "DESIGN-002 AC-3"` |
| TC-4 | AC-4 | The native popover opens and closes for a real rendered figure without client event state. | `pnpm e2e:web -- --grep "DESIGN-002 AC-4"` |

## Reading list

1. `.spec/prds/web-client/designs/concepts/ReadingColumn.dc.html` (31-48,103,118-123) — canonical figure, wide marker, caption, and unavailable treatment [PRIMARY PATTERN]
2. `.spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md` (134-148) — containment, #wide authoring, caption tiers, popover, and failure contract
3. `packages/web/components/molecules/Figure.tsx` (1-111) — reuse the existing figure and correct only containment plus the stable wide marker
4. `packages/web/components/organisms/DocumentBody.tsx` (140-170) — existing caption resolution and #wide stripping; do not duplicate
5. `packages/web/app/globals.css` (154-179) — existing token-backed CSS unavailable state

## Guardrails

### WRITE-ALLOWED

- packages/web/components/molecules/Figure.tsx (MODIFY)
- packages/web/e2e/figure-treatment.spec.ts (NEW)

### WRITE-PROHIBITED

- packages/web/app/globals.css - the unavailable state already exists; reuse and prove it
- packages/web/components/organisms/DocumentBody.tsx - reuse its existing caption and asset-resolution pipeline
- packages/web/styles/tokens.css - owned by DESIGN-004
- packages/platform/** - seed and origin behavior belong to platform tasks
- packages/web/app/(public)/** - public routing and data wiring belong to web tasks
- .github/** and deployment configuration - deployment is outside this task
- all files not explicitly listed in write_allowed

## Code pattern and design

### References

- .spec/prds/web-client/designs/concepts/ReadingColumn.dc.html
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md:134-148

### Pattern

A server-rendered Figure uses a plain img, token-backed frame, native popover, optional semantic figcaption, computed contain semantics, and a data-full-bleed marker derived directly from its existing fullBleed prop.

**Pattern source:** packages/web/components/molecules/Figure.tsx:56-109

### Interaction notes

- REQUIRED READING: .spec/prds/web-client/designs/concepts/ReadingColumn.dc.html
- Reuse the existing Figure, native popover, DocumentBody caption mapping, and .doc-figure-img failure state.
- The first figure remains eager/high priority; later figures remain lazy/async.
- The unavailable state retains the authored caption and uses document typography.
- The data-full-bleed marker exposes the existing fullBleed state; it does not introduce a second state.

**Anti-pattern:** Do not add object-cover, onError, use client, next/image, duplicate caption parsing, hardcoded colors/spacing, or a second figure component.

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

- **Implementer:** `frontend-designer`
- **Planner provenance:** `frontend-designer`
- **Rationale:** Owns the visual and semantic correction of the existing Figure while preserving the server-rendered public-reader boundary.
- **Reviewer:** Use the matching project-local reviewer; use `security-reviewer` for security-boundary changes.

## Evidence gates

- **AC-1:** `pnpm e2e:web -- --grep "DESIGN-002 AC-1"`
- **AC-2:** `pnpm e2e:web -- --grep "DESIGN-002 AC-2"`
- **AC-3:** `pnpm e2e:web -- --grep "DESIGN-002 AC-3"`
- **AC-4:** `pnpm e2e:web -- --grep "DESIGN-002 AC-4" && ! rg -n "onError|^[[:space:]]*[\"']use client[\"']" packages/web/components/molecules/Figure.tsx`
- **Gate 1:** `pnpm e2e:web -- --grep "DESIGN-002"` — With the real stack available, current Figure fails because computed object-fit is cover and data-full-bleed is absent; retain the failing one-run Playwright artifact.
- **Gate 2:** `pnpm e2e:web -- --grep "DESIGN-002"` — Exit 0 with 0 failed, 0 retried, and 0 skipped against the built Worker and real services.
- **Gate 3:** `pnpm --filter @holocron/web typecheck` — Exit 0.
- **Gate 4:** `pnpm --filter @holocron/web lint` — Exit 0.
- **Gate 5:** `pnpm --filter @holocron/web fallow:boundaries` — Exit 0 with no client/server boundary violation.
- **Gate 6:** `rg -n "data-full-bleed" packages/web/components/molecules/Figure.tsx && ! rg -n "mock|stub|skip|TODO|FIXME|onError|object-cover|^[[:space:]]*[\"']use client[\"']" packages/web/components/molecules/Figure.tsx packages/web/e2e/figure-treatment.spec.ts` — The stable marker exists and no prohibited implementation or fake proof remains.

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

- DESIGN-004.

## Notes

### PRD references

- .spec/prds/web-client/06-uc-read.md:38-50 (UC-READ-01)
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md:134-148
- .spec/prds/web-client/11-e2e-testing-criteria.md (UC-READ-01)
- .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/SPRINT.md:66-72

### Boundary contracts

- DocumentBody passes resolved src, semantic alt, optional caption, first, and fullBleed into Figure without a client boundary.
- Figure maps its existing fullBleed boolean to both grid-column placement and data-full-bleed.
- A failed real image request becomes the CSS unavailable state while its figcaption remains in the document flow.

### Provides

- contained-figure-rendering
- stable-authored-full-bleed-marker
- caption-tier-regression-proof
- css-only-unavailable-figure-proof

### Consumes

- DocumentBody image-to-Figure mapping
- existing .doc-figure-img unavailable state
- share-e2e-figures seeded markdown and real image assets

### Capabilities

- CAP-EDGE-01
- CAP-AUTH-02

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "DESIGN-002",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "real_seeded_figure_page": {
      "description": "The canonical five-figure public document created by the real seed CLI and served through the real local product stack.",
      "seed_method": "cli",
      "entrypoint": "DATABASE_URL=<non-production-postgres-url> pnpm seed:e2e --json",
      "records": [
        "documents.share_token=share-e2e-figures exists in real Postgres",
        "the markdown contains exactly five captioned image nodes",
        "exactly one image title contains #wide",
        "three images resolve through document_assets and the real blob root",
        "two images resolve over real HTTPS"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "The real five-figure page uses computed contain semantics, preserves every intrinsic ratio, and exposes exactly one authored full-bleed marker.",
      "verify": "pnpm e2e:web -- --grep \"DESIGN-002 AC-1\"",
      "maps_to_ac": null,
      "scenario": {
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "real local product stack",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "object-cover produces object_fit_mismatch_count greater than 0",
            "the authored marker is absent and full_bleed_marker_count=0",
            "empty static content produces image_count=0",
            "a stubbed image response hides natural_width_zero_count greater than 0"
          ]
        },
        "evidence": {
          "artifact_type": "screenshot",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "real_seeded_figure_page",
            "action": {
              "actor": "unauthenticated reader",
              "steps": [
                "cold-boot pnpm e2e:web",
                "open http://127.0.0.1:8788/d/share-e2e-figures in an empty browser context",
                "wait for all five real image responses",
                "read computed object-fit and compare natural and displayed aspect ratios",
                "count figure[data-full-bleed=\"true\"]"
              ]
            },
            "end_state": {
              "must_observe": [
                "image_count=5",
                "computed_contain_count=5",
                "ratio_pass_count=5",
                "max_ratio_delta_lt=0.02",
                "full_bleed_marker_count=1"
              ],
              "must_not_observe": [
                "image_count=0",
                "object_fit_mismatch_count greater than 0",
                "natural_width_zero_count greater than 0",
                "full_bleed_marker_count=0",
                "full_bleed_marker_count greater than 1"
              ]
            }
          }
        ],
        "id": "SC-DESIGN-002-1",
        "primary": true
      }
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "Rendered captions and alt attributes preserve the existing caption-tier contract.",
      "verify": "pnpm e2e:web -- --grep \"DESIGN-002 AC-2\"",
      "maps_to_ac": null,
      "scenario": {
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "real local product stack",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "a static canned caption stub produces caption_match_count less than 5",
            "duplicated alt-only text produces duplicate_accessible_name_count=1",
            "a dropped caption produces figcaption_count=4"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "real_seeded_figure_page",
            "action": {
              "actor": "unauthenticated reader",
              "steps": [
                "fetch the real origin JSON to derive expected authored captions",
                "open the built-worker public page",
                "read every figure caption and img alt from the rendered DOM",
                "compare the rendered pairs with the PRD tier rules"
              ]
            },
            "end_state": {
              "must_observe": [
                "figure_count=5",
                "figcaption_count=5",
                "caption_match_count=5"
              ],
              "must_not_observe": [
                "caption_match_count=0",
                "duplicate_accessible_name_count=1",
                "caption_text_contains=\"#wide\""
              ]
            }
          }
        ],
        "id": "SC-DESIGN-002-2",
        "primary": false
      }
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "One temporarily missing real blob produces one caption-preserving unavailable frame while four images remain loaded.",
      "verify": "pnpm e2e:web -- --grep \"DESIGN-002 AC-3\"",
      "maps_to_ac": null,
      "scenario": {
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "real local product stack and blob filesystem",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "removing the existing CSS fallback produces unavailable_text_count=0",
            "a mocked successful image response leaves loaded_image_count=5 after the blob rename",
            "hiding the whole figure produces retained_caption_count=0"
          ]
        },
        "evidence": {
          "artifact_type": "screenshot",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "real_seeded_figure_page",
            "action": {
              "actor": "test operator",
              "steps": [
                "resolve one seeded blob path through real Postgres",
                "rename only that blob",
                "hard reload the private browser page",
                "capture the unavailable slot",
                "restore the blob in finally"
              ]
            },
            "end_state": {
              "must_observe": [
                "unavailable_text=\"(image unavailable)\"",
                "unavailable_text_count=1",
                "loaded_image_count=4",
                "retained_caption_count=1"
              ],
              "must_not_observe": [
                "unavailable_text_count=0",
                "loaded_image_count=0",
                "retained_caption_count=0"
              ]
            }
          }
        ],
        "id": "SC-DESIGN-002-3",
        "primary": false
      }
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "The native popover opens and closes without client state.",
      "verify": "pnpm e2e:web -- --grep \"DESIGN-002 AC-4\" && ! rg -n \"onError|^[[:space:]]*[\\\"']use client[\\\"']\" packages/web/components/molecules/Figure.tsx",
      "maps_to_ac": null,
      "scenario": {
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "real local product stack",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "a no-op trigger leaves open_popover_count=0",
            "removing the native popover breaks trigger_target_match_count",
            "a client-only handler cannot operate in the server-rendered route"
          ]
        },
        "evidence": {
          "artifact_type": "screenshot",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "real_seeded_figure_page",
            "action": {
              "actor": "unauthenticated reader",
              "steps": [
                "open the built-worker page",
                "activate the first figure button",
                "assert its referenced native popover matches :popover-open",
                "press Escape"
              ]
            },
            "end_state": {
              "must_observe": [
                "trigger_count=5",
                "open_popover_count_after_activation=1",
                "open_popover_count_after_escape=0"
              ],
              "must_not_observe": [
                "client_error_count greater than 0",
                "trigger_target_match_count=0",
                "open_popover_count_after_activation greater than 1"
              ]
            }
          }
        ],
        "id": "SC-DESIGN-002-4",
        "primary": false
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "primary": false,
      "description": "Five real figures are contained and exactly one is marked full bleed.",
      "verify": "pnpm e2e:web -- --grep \"DESIGN-002 AC-1\"",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "All five authored captions match the origin and avoid duplicate accessible names.",
      "verify": "pnpm e2e:web -- --grep \"DESIGN-002 AC-2\"",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "The existing CSS failure path survives a real missing-blob test.",
      "verify": "pnpm e2e:web -- --grep \"DESIGN-002 AC-3\"",
      "maps_to_ac": "AC-3"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "primary": false,
      "description": "A real rendered figure's native popover opens and closes through browser interaction.",
      "verify": "pnpm e2e:web -- --grep \"DESIGN-002 AC-4\"",
      "maps_to_ac": "AC-4"
    }
  ]
}
-->

</details>
