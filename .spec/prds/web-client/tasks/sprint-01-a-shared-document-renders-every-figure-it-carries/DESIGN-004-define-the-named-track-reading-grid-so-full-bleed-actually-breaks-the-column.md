# Task DESIGN-004: Define the named-track reading grid so full-bleed actually breaks the column
> Status: ✅ Completed
> Completed: 2026-09-02T02:24:55Z

## What this does

At desktop width the #wide figure spans full-start/full-end and is wider than .measure while prose and normal figures remain measured; at phone width it reaches both viewport edges with zero radius and document.scrollWidth equals innerWidth.

## Why

Turn the existing .typeset wrapper into the PRD's named-track reading grid and remove the screen-width constraint that currently prevents an explicitly wide figure from leaving the measure.

## How to verify

`pnpm e2e:web -- --grep "DESIGN-004 AC-1"`

## Scope

- packages/web/styles/tokens.css (MODIFY)
- packages/web/components/screens/PublicReaderScreen.tsx (MODIFY)
- packages/web/e2e/reading-grid.spec.ts (NEW)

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

- **Test:** `pnpm e2e:web -- --grep "DESIGN-004 AC-1"`
- **Typecheck:** `pnpm --filter @holocron/web typecheck`
- **Lint:** `pnpm --filter @holocron/web lint`

## Outcome

At desktop width the #wide figure spans full-start/full-end and is wider than .measure while prose and normal figures remain measured; at phone width it reaches both viewport edges with zero radius and document.scrollWidth equals innerWidth.

## Critical constraints

- MUST define the exact full-start, measure-start, measure-end, and full-end grid lines from the PRD using existing gutter and measure tokens.
- MUST keep ordinary prose and ordinary figures in the measure track while an authored wide figure is measurably wider.
- MUST make the wide figure edge-to-edge with zero bleed radius below 640px without horizontal document overflow.
- NEVER use negative margins, transforms, viewport-width hacks, a width heuristic, duplicated reader markup, mocked viewport measurements, or skipped browser checks.
- NEVER add a new wrapper component for a pattern used once or change DocumentBody's markdown parsing.
- STRICTLY use var(--gutter), var(--measure), and existing radius/type tokens; do not add inline styles or hardcoded production CSS values.
- STRICTLY prove computed geometry in real Chromium and WebKit against the built-worker public route.

## Done when

- [ ] AC-1: the grid exposes full and measure tracks, the wide figure is wider than the measure, and no negative-margin or transform escape is present
- [ ] AC-2: the one marked figure spans the full track while every normal figure, heading, paragraph, list, and source block stays within measure-start and measure-end
- [ ] AC-3: the wide figure begins at x=0, ends at x=390, has zero bleed radius, and document.scrollWidth equals 390
- [ ] AC-4: all non-wide reading content remains within the same centered measure on desktop and within the guttered measure on phone while the wide figure alone escapes
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Specification

**Objective:** Turn the existing .typeset wrapper into the PRD's named-track reading grid and remove the screen-width constraint that currently prevents an explicitly wide figure from leaving the measure.

**Success state:** At desktop width the #wide figure spans full-start/full-end and is wider than .measure while prose and normal figures remain measured; at phone width it reaches both viewport edges with zero radius and document.scrollWidth equals innerWidth.

## Acceptance criteria

### AC-1: Named tracks exist in computed layout [PRIMARY]

- **GIVEN:** the built-worker figure document is open at a 1440px Chromium viewport
- **WHEN:** the browser inspects the computed .typeset grid and the wide and measure rectangles
- **THEN:** the grid exposes full and measure tracks, the wide figure is wider than the measure, and no negative-margin or transform escape is present
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** built Cloudflare Worker and real Playwright Chromium layout engine
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm e2e:web -- --grep "DESIGN-004 AC-1"`

#### Scenario contract

```json
{
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "real local product stack",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "a max-width block produces grid_container_count=0",
      "static injected markup can pass with real_seed_document_count=0",
      "a negative-margin escape produces negative_margin_count=1"
    ]
  },
  "evidence": {
    "artifact_type": "screenshot",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "real_seeded_wide_figure_page",
      "action": {
        "actor": "unauthenticated desktop reader",
        "steps": [
          "cold-boot pnpm e2e:web",
          "open the real built-worker route at 1440px",
          "read computed grid-template-columns",
          "measure figure[data-full-bleed] and .measure"
        ]
      },
      "end_state": {
        "must_observe": [
          "display=\"grid\"",
          "grid_container_count=1",
          "wide_breakout_count=1",
          "wide_minus_measure_px_min=1",
          "wide_margin_inline_start_px=0",
          "wide_transform=\"none\""
        ],
        "must_not_observe": [
          "wide_breakout_count=0",
          "negative_margin_count=1",
          "document_overflow_px_min=1"
        ]
      }
    }
  ],
  "id": "SC-DESIGN-004-1",
  "primary": true
}
```

### AC-2: Only the authored wide figure breaks measure

- **GIVEN:** share-e2e-figures renders one authored #wide figure, four normal figures, and prose
- **WHEN:** the browser compares each direct .typeset child's rectangle with the measure track
- **THEN:** the one marked figure spans the full track while every normal figure, heading, paragraph, list, and source block stays within measure-start and measure-end
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** built Cloudflare Worker plus real seeded document and Chromium
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm e2e:web -- --grep "DESIGN-004 AC-2"`

#### Scenario contract

```json
{
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "real local product stack",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "assign every Figure to the full track",
      "assign every direct child to full",
      "remove the real #wide author marker"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "real_seeded_wide_figure_page",
      "action": {
        "actor": "unauthenticated desktop reader",
        "steps": [
          "open the real document",
          "collect rectangles for direct .typeset children",
          "classify the one data-full-bleed figure and all other children",
          "compare each class with the measure bounds"
        ]
      },
      "end_state": {
        "must_observe": [
          "full_bleed_count=1",
          "normal_figure_count=4",
          "normal_children_outside_measure_count=0"
        ],
        "must_not_observe": [
          "full_bleed_count=0",
          "full_bleed_count greater than 1",
          "ordinary paragraph wider than measure"
        ]
      }
    }
  ],
  "id": "SC-DESIGN-004-2",
  "primary": false
}
```

### AC-3: Phone full bleed reaches both edges without overflow

- **GIVEN:** the same built-worker document is open in WebKit at a 390px phone viewport with an empty storage state
- **WHEN:** the browser measures the wide figure, its image radius, viewport width, and document scroll width
- **THEN:** the wide figure begins at x=0, ends at x=390, has zero bleed radius, and document.scrollWidth equals 390
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** built Cloudflare Worker and real Playwright WebKit phone layout engine
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm e2e:web -- --project=webkit --grep "DESIGN-004 AC-3"`

#### Scenario contract

```json
{
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "real local product stack",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the retained padded wrapper produces wide_left_px=20",
      "a static desktop-only screenshot produces webkit_case_count=0",
      "a 100vw negative-margin hack produces document_overflow_px_min=1"
    ]
  },
  "evidence": {
    "artifact_type": "screenshot",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "real_seeded_wide_figure_page",
      "action": {
        "actor": "unauthenticated phone reader",
        "steps": [
          "open the built-worker page in WebKit at 390px",
          "measure the wide figure edges and image radius",
          "compare document.scrollWidth with window.innerWidth"
        ]
      },
      "end_state": {
        "must_observe": [
          "wide_left_px=0",
          "wide_right_px=390",
          "border_radius_px=0",
          "document_scroll_width_px=390"
        ],
        "must_not_observe": [
          "rendered_wide_figure_count=0",
          "wide_figure_width_px=0",
          "wide_left_px=20",
          "border_radius_px_min=1",
          "document_overflow_px_min=1"
        ]
      }
    }
  ],
  "id": "SC-DESIGN-004-3",
  "primary": false
}
```

### AC-4: Measured header and prose remain aligned across breakpoints

- **GIVEN:** the real public document is rendered at desktop and phone widths
- **WHEN:** the browser compares ProvenanceHeader, headings, paragraphs, normal figures, and captions with the measure bounds at each viewport
- **THEN:** all non-wide reading content remains within the same centered measure on desktop and within the guttered measure on phone while the wide figure alone escapes
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** built Cloudflare Worker with real Chromium and WebKit layout
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm e2e:web -- --grep "DESIGN-004 AC-4"`

#### Scenario contract

```json
{
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "real local product stack",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "widening all content produces ordinary_content_outside_measure_count=1",
      "a duplicated static mobile reader produces duplicate_mobile_tree_count=1",
      "removing the gutter produces ordinary_content_left_inset_px=0"
    ]
  },
  "evidence": {
    "artifact_type": "screenshot",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "real_seeded_wide_figure_page",
      "action": {
        "actor": "unauthenticated desktop reader",
        "steps": [
          "open the real page at 1440px",
          "measure header, prose, normal figures, captions, and the full figure"
        ]
      },
      "end_state": {
        "must_observe": [
          "ordinary_content_outside_measure_count=0",
          "wide_figure_outside_measure_count=1"
        ],
        "must_not_observe": [
          "ordinary_content_count=0",
          "wide_figure_width_px=0",
          "ordinary_content_outside_measure_count=1",
          "normal_figure_full_track_count=1"
        ]
      }
    },
    {
      "start_ref": "real_seeded_wide_figure_page",
      "action": {
        "actor": "unauthenticated phone reader",
        "steps": [
          "open the same real page at 390px",
          "measure prose insets and wide figure edges"
        ]
      },
      "end_state": {
        "must_observe": [
          "ordinary_content_left_inset_px=20",
          "wide_figure_left_px=0"
        ],
        "must_not_observe": [
          "ordinary_content_left_inset_px=0",
          "duplicate_mobile_tree_count=1"
        ]
      }
    }
  ],
  "id": "SC-DESIGN-004-4",
  "primary": false
}
```

## Test criteria

| ID | Maps to | Boolean criterion | Verify |
|---|---|---|---|
| TC-1 | AC-1 | The real .typeset layout exposes named full and measure tracks and its wide figure is wider than the measure. | `pnpm e2e:web -- --grep "DESIGN-004 AC-1"` |
| TC-2 | AC-2 | Exactly one authored wide figure leaves the measure while every ordinary child remains measured. | `pnpm e2e:web -- --grep "DESIGN-004 AC-2"` |
| TC-3 | AC-3 | At 390px the wide figure reaches both viewport edges with zero radius and no horizontal overflow. | `pnpm e2e:web -- --project=webkit --grep "DESIGN-004 AC-3"` |
| TC-4 | AC-4 | Header, prose, normal figures, and captions stay aligned to the measure at desktop and phone widths. | `pnpm e2e:web -- --grep "DESIGN-004 AC-4"` |

## Reading list

1. `.spec/prds/web-client/designs/concepts/ReadingColumn.dc.html` (10,103-123) — canonical named grid, wide figure, and unavailable state [PRIMARY PATTERN]
2. `.spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md` (112-118) — exact named-track formula and phone full-bleed behavior
3. `packages/web/styles/tokens.css` (303-320) — existing .measure and .typeset token surfaces
4. `packages/web/components/screens/PublicReaderScreen.tsx` (1-55) — current max-width and gutter wrapper that constrains full bleed
5. `packages/web/components/organisms/DocumentBody.tsx` (168-180) — reuse the single typeset measure wrapper without changing markdown logic
6. `brain/docs/REACT-RULES.md` (1-end) — React composition and server/client boundaries

## Guardrails

### WRITE-ALLOWED

- packages/web/styles/tokens.css (MODIFY)
- packages/web/components/screens/PublicReaderScreen.tsx (MODIFY)
- packages/web/e2e/reading-grid.spec.ts (NEW)

### WRITE-PROHIBITED

- packages/web/components/molecules/Figure.tsx - owned by DESIGN-002
- packages/web/components/organisms/DocumentBody.tsx - reuse its existing wrapper and markdown mapping
- packages/platform/** - seed and origin behavior belong to platform tasks
- packages/web/app/(public)/** - routing and data wiring belong to web tasks
- .github/** and deployment configuration - deployment is outside this task
- all files not explicitly listed in write_allowed

## Code pattern and design

### References

- .spec/prds/web-client/designs/concepts/ReadingColumn.dc.html
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md:112-118

### Pattern

A full-width CSS grid declares [full-start], [measure-start], [measure-end], and [full-end]; ordinary children use measure and the one authored wide Figure uses full.

**Pattern source:** .spec/prds/web-client/designs/concepts/ReadingColumn.dc.html:10 and .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md:112

### Interaction notes

- REQUIRED READING: .spec/prds/web-client/designs/concepts/ReadingColumn.dc.html
- Reuse .typeset, .measure, PublicReaderScreen, DocumentBody, and Figure; do not create a second reader or grid component.
- All direct typeset children default to the measure track; only figure[data-full-bleed] occupies the full track.
- Below 640px the authored wide figure reaches both viewport edges and its bleed radius token resolves to zero.

**Anti-pattern:** Do not use max-width on the grid root, negative margins, translate transforms, 100vw overflow hacks, a width heuristic, duplicated mobile markup, or hardcoded gutters.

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
- **Rationale:** Owns the reading-column composition and token-driven responsive layout without changing document parsing or data flow.
- **Reviewer:** Use the matching project-local reviewer; use `security-reviewer` for security-boundary changes.

## Evidence gates

- **AC-1:** `pnpm e2e:web -- --grep "DESIGN-004 AC-1"`
- **AC-2:** `pnpm e2e:web -- --grep "DESIGN-004 AC-2"`
- **AC-3:** `pnpm e2e:web -- --project=webkit --grep "DESIGN-004 AC-3"`
- **AC-4:** `pnpm e2e:web -- --grep "DESIGN-004 AC-4"`
- **Gate 1:** `pnpm e2e:web -- --grep "DESIGN-004"` — Before implementation, the wide-width assertion fails because .typeset has no named grid; retain the failing one-run Playwright artifact.
- **Gate 2:** `pnpm e2e:web -- --grep "DESIGN-004"` — Exit 0 with 0 failed, 0 retried, and 0 skipped in Chromium and WebKit against the built Worker.
- **Gate 3:** `pnpm --filter @holocron/web typecheck` — Exit 0.
- **Gate 4:** `pnpm --filter @holocron/web lint` — Exit 0.
- **Gate 5:** `pnpm --filter @holocron/web fallow:boundaries` — Exit 0.
- **Gate 6:** `! rg -n "margin-(left|right):[[:space:]]*-|translateX|100vw|mock|stub|skip|TODO|FIXME" packages/web/styles/tokens.css packages/web/components/screens/PublicReaderScreen.tsx packages/web/e2e/reading-grid.spec.ts` — Exit 0 because the named grid uses tokens and no prohibited escape or fake proof is present.

The embedded scenario contract was validated during planning with `validate_scenario.py`; the durable task charter is validated with `~/Projects/brain/scripts/surface/surface charter validate <task-file>`.

## Review criteria

- Every AC has real RED evidence and independently reproducible GREEN evidence.
- Tests exercise the named real service and fail if that integration breaks.
- No core behavior is mocked, stubbed, skipped, or replaced with test-only instrumentation.
- The implementation stays within WRITE-ALLOWED and preserves every critical constraint.
- The reviewer records `APPROVED` or actionable `NEEDS_FIXES` findings tied to evidence.

## Dependencies

### Depends on

- DESIGN-002.

### Blocks

- None.

## Notes

### PRD references

- .spec/prds/web-client/06-uc-read.md:38-50 (UC-READ-01)
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md:112-118
- .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/SPRINT.md:69

### Boundary contracts

- DocumentBody remains the single markdown renderer; the grid changes only placement of its direct rendered children.
- Only an explicitly authored #wide Figure spans full-start/full-end; all other document children remain measure-start/measure-end.

### Provides

- named-full-and-measure-grid-contract
- responsive-full-bleed-layout

### Consumes

- existing typeset and measure classes
- Figure fullBleed marker
- shared semantic spacing and measure tokens

### Capabilities

- CAP-EDGE-01
- CAP-AUTH-02

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "DESIGN-004",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "real_seeded_wide_figure_page": {
      "description": "The real seeded public document containing one authored #wide figure plus normal figures and prose, served through the built Worker.",
      "seed_method": "cli",
      "entrypoint": "DATABASE_URL=<non-production-postgres-url> pnpm seed:e2e --json",
      "records": [
        "documents.share_token=share-e2e-figures exists in real Postgres",
        "the markdown contains exactly one #wide figure and four normal figures",
        "the page is served by the real Hono origin and built vinext Worker"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "the grid exposes full and measure tracks, the wide figure is wider than the measure, and no negative-margin or transform escape is present",
      "verify": "pnpm e2e:web -- --grep \"DESIGN-004 AC-1\"",
      "maps_to_ac": null,
      "scenario": {
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "real local product stack",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "a max-width block produces grid_container_count=0",
            "static injected markup can pass with real_seed_document_count=0",
            "a negative-margin escape produces negative_margin_count=1"
          ]
        },
        "evidence": {
          "artifact_type": "screenshot",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "real_seeded_wide_figure_page",
            "action": {
              "actor": "unauthenticated desktop reader",
              "steps": [
                "cold-boot pnpm e2e:web",
                "open the real built-worker route at 1440px",
                "read computed grid-template-columns",
                "measure figure[data-full-bleed] and .measure"
              ]
            },
            "end_state": {
              "must_observe": [
                "display=\"grid\"",
                "grid_container_count=1",
                "wide_breakout_count=1",
                "wide_minus_measure_px_min=1",
                "wide_margin_inline_start_px=0",
                "wide_transform=\"none\""
              ],
              "must_not_observe": [
                "wide_breakout_count=0",
                "negative_margin_count=1",
                "document_overflow_px_min=1"
              ]
            }
          }
        ],
        "id": "SC-DESIGN-004-1",
        "primary": true
      }
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "the one marked figure spans the full track while every normal figure, heading, paragraph, list, and source block stays within measure-start and measure-end",
      "verify": "pnpm e2e:web -- --grep \"DESIGN-004 AC-2\"",
      "maps_to_ac": null,
      "scenario": {
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "real local product stack",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "assign every Figure to the full track",
            "assign every direct child to full",
            "remove the real #wide author marker"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "real_seeded_wide_figure_page",
            "action": {
              "actor": "unauthenticated desktop reader",
              "steps": [
                "open the real document",
                "collect rectangles for direct .typeset children",
                "classify the one data-full-bleed figure and all other children",
                "compare each class with the measure bounds"
              ]
            },
            "end_state": {
              "must_observe": [
                "full_bleed_count=1",
                "normal_figure_count=4",
                "normal_children_outside_measure_count=0"
              ],
              "must_not_observe": [
                "full_bleed_count=0",
                "full_bleed_count greater than 1",
                "ordinary paragraph wider than measure"
              ]
            }
          }
        ],
        "id": "SC-DESIGN-004-2",
        "primary": false
      }
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "the wide figure begins at x=0, ends at x=390, has zero bleed radius, and document.scrollWidth equals 390",
      "verify": "pnpm e2e:web -- --project=webkit --grep \"DESIGN-004 AC-3\"",
      "maps_to_ac": null,
      "scenario": {
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "real local product stack",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the retained padded wrapper produces wide_left_px=20",
            "a static desktop-only screenshot produces webkit_case_count=0",
            "a 100vw negative-margin hack produces document_overflow_px_min=1"
          ]
        },
        "evidence": {
          "artifact_type": "screenshot",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "real_seeded_wide_figure_page",
            "action": {
              "actor": "unauthenticated phone reader",
              "steps": [
                "open the built-worker page in WebKit at 390px",
                "measure the wide figure edges and image radius",
                "compare document.scrollWidth with window.innerWidth"
              ]
            },
            "end_state": {
              "must_observe": [
                "wide_left_px=0",
                "wide_right_px=390",
                "border_radius_px=0",
                "document_scroll_width_px=390"
              ],
              "must_not_observe": [
                "rendered_wide_figure_count=0",
                "wide_figure_width_px=0",
                "wide_left_px=20",
                "border_radius_px_min=1",
                "document_overflow_px_min=1"
              ]
            }
          }
        ],
        "id": "SC-DESIGN-004-3",
        "primary": false
      }
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "all non-wide reading content remains within the same centered measure on desktop and within the guttered measure on phone while the wide figure alone escapes",
      "verify": "pnpm e2e:web -- --grep \"DESIGN-004 AC-4\"",
      "maps_to_ac": null,
      "scenario": {
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "real local product stack",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "widening all content produces ordinary_content_outside_measure_count=1",
            "a duplicated static mobile reader produces duplicate_mobile_tree_count=1",
            "removing the gutter produces ordinary_content_left_inset_px=0"
          ]
        },
        "evidence": {
          "artifact_type": "screenshot",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "real_seeded_wide_figure_page",
            "action": {
              "actor": "unauthenticated desktop reader",
              "steps": [
                "open the real page at 1440px",
                "measure header, prose, normal figures, captions, and the full figure"
              ]
            },
            "end_state": {
              "must_observe": [
                "ordinary_content_outside_measure_count=0",
                "wide_figure_outside_measure_count=1"
              ],
              "must_not_observe": [
                "ordinary_content_count=0",
                "wide_figure_width_px=0",
                "ordinary_content_outside_measure_count=1",
                "normal_figure_full_track_count=1"
              ]
            }
          },
          {
            "start_ref": "real_seeded_wide_figure_page",
            "action": {
              "actor": "unauthenticated phone reader",
              "steps": [
                "open the same real page at 390px",
                "measure prose insets and wide figure edges"
              ]
            },
            "end_state": {
              "must_observe": [
                "ordinary_content_left_inset_px=20",
                "wide_figure_left_px=0"
              ],
              "must_not_observe": [
                "ordinary_content_left_inset_px=0",
                "duplicate_mobile_tree_count=1"
              ]
            }
          }
        ],
        "id": "SC-DESIGN-004-4",
        "primary": false
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "primary": false,
      "description": "The real .typeset layout exposes named full and measure tracks and its wide figure is wider than the measure.",
      "verify": "pnpm e2e:web -- --grep \"DESIGN-004 AC-1\"",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "Exactly one authored wide figure leaves the measure while every ordinary child remains measured.",
      "verify": "pnpm e2e:web -- --grep \"DESIGN-004 AC-2\"",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "At 390px the wide figure reaches both viewport edges with zero radius and no horizontal overflow.",
      "verify": "pnpm e2e:web -- --project=webkit --grep \"DESIGN-004 AC-3\"",
      "maps_to_ac": "AC-3"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "primary": false,
      "description": "Header, prose, normal figures, and captions stay aligned to the measure at desktop and phone widths.",
      "verify": "pnpm e2e:web -- --grep \"DESIGN-004 AC-4\"",
      "maps_to_ac": "AC-4"
    }
  ]
}
-->

</details>
