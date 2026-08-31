# Task DESIGN-002: Figure treatment: contain never cover, three-tier captions, unavailable fallback

## What this does

The built-worker page /d/share-e2e-figures shows five uncropped figures with the expected captions; a renamed real blob produces one token-styled unavailable frame while the other four remain loaded; the native popover opens and closes without a React client boundary.

## Why

Correct the existing Figure component so authored images are fully visible, captions retain the three-tier semantic contract, native enlargement remains usable, and a missing blob produces the designed unavailable frame without client JavaScript.

## How to verify

`pnpm e2e:web -- --grep "DESIGN-002 AC-1"`

## Scope

- packages/web/components/molecules/Figure.tsx (MODIFY)
- packages/web/app/globals.css (MODIFY)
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

- **Test:** `pnpm e2e:web -- --grep "DESIGN-002 AC-1"`
- **Typecheck:** `pnpm --filter @holocron/web typecheck`
- **Lint:** `pnpm --filter @holocron/web lint`

## Outcome

The built-worker page /d/share-e2e-figures shows five uncropped figures with the expected captions; a renamed real blob produces one token-styled unavailable frame while the other four remain loaded; the native popover opens and closes without a React client boundary.

## Critical constraints

- MUST render every inline figure with contain semantics and preserve its intrinsic aspect ratio.
- MUST preserve the PRD caption tiers: title becomes caption while alt remains; alt-only becomes caption while image alt becomes empty; empty alt and no title produces no caption.
- MUST keep enlarge behavior on the native popover and keep the unavailable state CSS-only.
- NEVER add object-cover, a figure-ratio heuristic, onError, use client, a mocked image response, a skipped test, or a placeholder success path.
- NEVER replace the plain img with next/image or duplicate DocumentBody's existing caption-resolution pipeline.
- STRICTLY use existing paper, rule, typography, radius, gutter, and flow tokens; do not add inline styles or hardcoded design values.
- STRICTLY verify through the built vinext Worker, real Hono origin, real non-production Postgres, real blob filesystem, and a private Playwright browser.

## Done when

- [ ] AC-1: exactly five images are loaded and all five ratio deltas are below 0.02, with no frame using cover cropping
- [ ] AC-2: the page contains five figcaptions matching the seeded markdown and image alt attributes follow the title, alt-only, and empty-alt rules without duplicate spoken captions
- [ ] AC-3: one slot displays the literal (image unavailable) in document typography with its caption retained while the other four figures remain loaded
- [ ] AC-4: the full image enters and leaves :popover-open, and the public Figure source contains no onError or use client directive
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Specification

**Objective:** Correct the existing Figure component so authored images are fully visible, captions retain the three-tier semantic contract, native enlargement remains usable, and a missing blob produces the designed unavailable frame without client JavaScript.

**Success state:** The built-worker page /d/share-e2e-figures shows five uncropped figures with the expected captions; a renamed real blob produces one token-styled unavailable frame while the other four remain loaded; the native popover opens and closes without a React client boundary.

## Acceptance criteria

### AC-1: Every loaded figure is contained [PRIMARY]

- **GIVEN:** the real seed CLI has created share-e2e-figures and pnpm e2e:web has cold-booted Postgres, the Hono origin, and the built vinext Worker
- **WHEN:** a private Chromium page opens /d/share-e2e-figures and measures each image's natural and rendered aspect ratios
- **THEN:** exactly five images are loaded and all five ratio deltas are below 0.02, with no frame using cover cropping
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
      "object-cover produces ratio_pass_count<5",
      "empty static content produces image_count=0",
      "a stubbed image response hides natural_width_zero_count>0"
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
          "compare natural and displayed aspect ratios"
        ]
      },
      "end_state": {
        "must_observe": [
          "image_count=5",
          "ratio_pass_count=5",
          "max_ratio_delta_lt=0.02"
        ],
        "must_not_observe": [
          "image_count=0",
          "natural_width_zero_count=1",
          "ratio_fail_count=1"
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
      "a static canned caption produces caption_match_count<5",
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

### AC-3: A missing real blob shows the CSS unavailable state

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
      "removing the CSS fallback produces unavailable_text_count=0",
      "a mocked successful image response produces loaded_image_count=5 after the blob rename",
      "hiding the complete figure produces retained_caption_count=0"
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
      "a static no-op trigger leaves open_popover_count=0 after activation",
      "a mocked click handler can pass with native_popover_count=0",
      "removing the popover produces trigger_target_match_count=0"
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
          "client_error_count=1",
          "trigger_target_match_count=0",
          "open_popover_count_after_activation=2"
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
| TC-1 | AC-1 | All five real figures preserve their intrinsic aspect ratios on the built-worker page. | `pnpm e2e:web -- --grep "DESIGN-002 AC-1"` |
| TC-2 | AC-2 | Rendered figure captions and alt attributes match the authored caption-tier contract. | `pnpm e2e:web -- --grep "DESIGN-002 AC-2"` |
| TC-3 | AC-3 | One missing real blob produces exactly one caption-preserving unavailable frame. | `pnpm e2e:web -- --grep "DESIGN-002 AC-3"` |
| TC-4 | AC-4 | The native popover opens and closes for a real rendered figure without client event state. | `pnpm e2e:web -- --grep "DESIGN-002 AC-4"` |

## Reading list

1. `.spec/prds/web-client/designs/concepts/ReadingColumn.dc.html` (31-48,103,118-123) — canonical figure, wide-figure, caption, and unavailable-state treatment [PRIMARY PATTERN]
2. `.spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md` (134-148) — figure loading, #wide authoring, caption tiers, popover, and CSS failure contract
3. `packages/web/components/molecules/Figure.tsx` (1-130) — existing reusable Figure, native popover, object-cover defect, caption rendering
4. `packages/web/components/organisms/DocumentBody.tsx` (140-180) — existing three-tier mapping and #wide stripping; reuse without duplication
5. `packages/web/app/globals.css` (154-179) — existing token-backed CSS unavailable state
6. `brain/docs/REACT-RULES.md` (1-end) — React server/client and hook constraints

## Guardrails

### WRITE-ALLOWED

- packages/web/components/molecules/Figure.tsx (MODIFY)
- packages/web/app/globals.css (MODIFY)
- packages/web/e2e/figure-treatment.spec.ts (NEW)

### WRITE-PROHIBITED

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

A server-rendered Figure uses a plain img, token-backed frame, native popovertarget/popover pairing, and an optional semantic figcaption.

**Pattern source:** packages/web/components/molecules/Figure.tsx:56-123 and packages/web/app/globals.css:154-179

### Interaction notes

- REQUIRED READING: .spec/prds/web-client/designs/concepts/ReadingColumn.dc.html
- Reuse the existing Figure, native popover, DocumentBody caption mapping, and .doc-figure-img failure state.
- The first figure remains eager/high priority; later figures remain lazy/async.
- The unavailable state retains the authored caption and uses document typography.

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
- **Rationale:** Owns the visual and semantic treatment of figures while preserving the server-rendered public-reader boundary.
- **Reviewer:** Use the matching project-local reviewer; use `security-reviewer` for security-boundary changes.

## Evidence gates

- **AC-1:** `pnpm e2e:web -- --grep "DESIGN-002 AC-1"`
- **AC-2:** `pnpm e2e:web -- --grep "DESIGN-002 AC-2"`
- **AC-3:** `pnpm e2e:web -- --grep "DESIGN-002 AC-3"`
- **AC-4:** `pnpm e2e:web -- --grep "DESIGN-002 AC-4" && ! rg -n "onError|^[[:space:]]*[\"']use client[\"']" packages/web/components/molecules/Figure.tsx`
- **Gate 1:** `pnpm e2e:web -- --grep "DESIGN-002"` — Before implementation, at least the containment case fails against object-cover; retain the failing one-run Playwright artifact.
- **Gate 2:** `pnpm e2e:web -- --grep "DESIGN-002"` — Exit 0 with 0 failed, 0 retried, and 0 skipped against the built Worker and real services.
- **Gate 3:** `pnpm --filter @holocron/web typecheck` — Exit 0.
- **Gate 4:** `pnpm --filter @holocron/web lint` — Exit 0.
- **Gate 5:** `pnpm --filter @holocron/web fallow:boundaries` — Exit 0 with no client/server boundary violation.
- **Gate 6:** `! rg -n "mock|stub|skip|TODO|FIXME|onError|object-cover|^[[:space:]]*[\"']use client[\"']" packages/web/components/molecules/Figure.tsx packages/web/e2e/figure-treatment.spec.ts` — Exit 0 because none of the prohibited patterns are present.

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

- .spec/prds/web-client/06-uc-read.md:38-50 (UC-READ-01)
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md:134-148
- .spec/prds/web-client/11-e2e-testing-criteria.md (UC-READ-01)
- .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/SPRINT.md:66-72

### Boundary contracts

- DocumentBody passes resolved src, semantic alt, optional caption, first, and fullBleed into Figure without a client boundary.
- A failed real image request becomes the CSS unavailable state while its figcaption remains in the document flow.

### Provides

- contained-figure-rendering
- caption-tier-semantics
- css-only-unavailable-figure-state

### Consumes

- DocumentBody image-to-Figure mapping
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
      "description": "The canonical public figure document created by the real seed CLI and served through the real local product stack.",
      "seed_method": "cli",
      "entrypoint": "DATABASE_URL=<non-production-postgres-url> pnpm seed:e2e --json",
      "records": [
        "documents.share_token=share-e2e-figures exists in real Postgres",
        "the markdown contains exactly five authored image nodes and their authored captions",
        "three image requests resolve through document_assets and the real blob root; the remaining authored remote figures resolve over real HTTP"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "exactly five images are loaded and all five ratio deltas are below 0.02, with no frame using cover cropping",
      "verify": "pnpm e2e:web -- --grep \"DESIGN-002 AC-1\"",
      "maps_to_ac": null,
      "scenario": {
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "real local product stack",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "object-cover produces ratio_pass_count<5",
            "empty static content produces image_count=0",
            "a stubbed image response hides natural_width_zero_count>0"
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
                "compare natural and displayed aspect ratios"
              ]
            },
            "end_state": {
              "must_observe": [
                "image_count=5",
                "ratio_pass_count=5",
                "max_ratio_delta_lt=0.02"
              ],
              "must_not_observe": [
                "image_count=0",
                "natural_width_zero_count=1",
                "ratio_fail_count=1"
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
      "description": "the page contains five figcaptions matching the seeded markdown and image alt attributes follow the title, alt-only, and empty-alt rules without duplicate spoken captions",
      "verify": "pnpm e2e:web -- --grep \"DESIGN-002 AC-2\"",
      "maps_to_ac": null,
      "scenario": {
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "real local product stack",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "a static canned caption produces caption_match_count<5",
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
      "description": "one slot displays the literal (image unavailable) in document typography with its caption retained while the other four figures remain loaded",
      "verify": "pnpm e2e:web -- --grep \"DESIGN-002 AC-3\"",
      "maps_to_ac": null,
      "scenario": {
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "real local product stack and blob filesystem",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "removing the CSS fallback produces unavailable_text_count=0",
            "a mocked successful image response produces loaded_image_count=5 after the blob rename",
            "hiding the complete figure produces retained_caption_count=0"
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
      "description": "the full image enters and leaves :popover-open, and the public Figure source contains no onError or use client directive",
      "verify": "pnpm e2e:web -- --grep \"DESIGN-002 AC-4\" && ! rg -n \"onError|^[[:space:]]*[\\\"']use client[\\\"']\" packages/web/components/molecules/Figure.tsx",
      "maps_to_ac": null,
      "scenario": {
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "real local product stack",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "a static no-op trigger leaves open_popover_count=0 after activation",
            "a mocked click handler can pass with native_popover_count=0",
            "removing the popover produces trigger_target_match_count=0"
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
                "client_error_count=1",
                "trigger_target_match_count=0",
                "open_popover_count_after_activation=2"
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
      "description": "All five real figures preserve their intrinsic aspect ratios on the built-worker page.",
      "verify": "pnpm e2e:web -- --grep \"DESIGN-002 AC-1\"",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "Rendered figure captions and alt attributes match the authored caption-tier contract.",
      "verify": "pnpm e2e:web -- --grep \"DESIGN-002 AC-2\"",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "One missing real blob produces exactly one caption-preserving unavailable frame.",
      "verify": "pnpm e2e:web -- --grep \"DESIGN-002 AC-3\"",
      "maps_to_ac": "AC-3"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "primary": false,
      "description": "The native popover opens and closes for a real rendered figure without client event state.",
      "verify": "pnpm e2e:web -- --grep \"DESIGN-002 AC-4\"",
      "maps_to_ac": "AC-4"
    }
  ]
}
-->

</details>
