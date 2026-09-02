# Task WEB-010: The reference-flow spec: figures survive a cold boot
> Status: ✅ Completed
> Completed: 2026-09-02T04:25:19Z

## What this does

The full root E2E run passes in Chromium and WebKit at both viewports, with five raw figures, four decoded images, three real local asset responses, one accessible fallback, and indistinguishable 404 isolation failures.

## Why

Encode the sprint reference flow as a real cold-boot Playwright specification that proves server-rendered figures, image containment, missing-blob resilience, and asset-token isolation.

## How to verify

`pnpm e2e:web -- --grep "raw HTML carries five figures"`

## Scope

- packages/web/e2e/reference-flow.spec.ts
- packages/web/e2e/fixtures/reference-flow.ts
- packages/web/e2e/fixtures/share-e2e-figures.ts
- packages/web/e2e/fixtures/assets/**
- packages/web/package.json

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 01](./SPRINT.md)
> Status: Backlog
> Assignee: `nextjs-implementer`
> Priority: P0
> Points: 5
> Wave: E
> Task type: implementation
> Proposed by: `nextjs-planner`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Runtime commands

- **Test:** `pnpm e2e:web -- --grep "raw HTML carries five figures"`
- **Typecheck:** `pnpm --filter @holocron/web run typecheck`
- **Lint:** `pnpm --filter @holocron/web run lint`

## Outcome

The full root E2E run passes in Chromium and WebKit at both viewports, with five raw figures, four decoded images, three real local asset responses, one accessible fallback, and indistinguishable 404 isolation failures.

## Critical constraints

- Assert the raw HTML response before hydration.
- Run Chromium and WebKit at 1280x800 and 390x844 against the real cold-boot stack.
- Observe three real local asset responses and manipulate one real blob for the missing-file case.
- Compare owned, cross-document, and never-issued token behavior through the public Worker route.
- Never intercept browser requests, inject image dimensions, use HAR replay, mock assets, fake tokens, or substitute placeholder blobs.
- Never skip a browser, viewport, missing-file, or isolation case.
- Never modify production App Router, platform, or Worker code from this specification task.
- Raw HTML contains exactly 5 figure image elements.
- Exactly 4 images decode and exactly 3 local asset responses succeed.
- Both non-owning token cases return generic 404 responses with no distinguishing metadata.

## Done when

- [ ] AC-1: then the Worker returns HTTP `200` and the raw HTML contains exactly `5` figure image elements.
- [ ] AC-2: then exactly `4` images have naturalWidth greater than zero, all `5` figure boxes remain in the reader viewport without crop, and the missing figure shows the unavailable fallback.
- [ ] AC-3: then exactly `3` local asset requests return HTTP `200`, an `image/*` content type, and a non-empty body.
- [ ] AC-4: then the page remains HTTP `200`, the affected slot renders `(image unavailable)`, and the other `4` figures remain intact.
- [ ] AC-5: then only the owning pair returns an image with HTTP `200`; both non-owning tokens return the same generic HTTP `404` without metadata leakage.
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Specification

**Objective:** Encode the sprint reference flow as a real cold-boot Playwright specification that proves server-rendered figures, image containment, missing-blob resilience, and asset-token isolation.

**Success state:** The full root E2E run passes in Chromium and WebKit at both viewports, with five raw figures, four decoded images, three real local asset responses, one accessible fallback, and indistinguishable 404 isolation failures.

## Acceptance criteria

### AC-1: Raw anonymous HTML carries all figures [PRIMARY]

- **GIVEN:** Given the seeded share-e2e-figures document and the cold-booted real stack,
- **WHEN:** when an anonymous client fetches `/d/share-e2e-figures` without browser hydration,
- **THEN:** then the Worker returns HTTP `200` and the raw HTML contains exactly `5` figure image elements.
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** real vinext Worker HTML response
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm e2e:web -- --grep "raw HTML carries five figures"`

#### Scenario contract

```json
{
  "id": "SC-WEB-010-1",
  "test_tier": "e2e",
  "primary": true,
  "verification_service": "real vinext Worker HTML response",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the server-rendered figures are removed",
      "the response is replaced by an empty static shell",
      "the origin document is mocked"
    ]
  },
  "evidence": {
    "artifact_type": "api_response"
  },
  "cases": [
    {
      "start_ref": "reference_stack",
      "action": {
        "actor": "test operator",
        "steps": [
          "Cold-boot the real seeded stack with pnpm e2e:web.",
          "Fetch /d/share-e2e-figures anonymously before hydration.",
          "Parse the returned raw HTML and count figure image elements."
        ]
      },
      "end_state": {
        "must_observe": [
          "The anonymous Worker response status is `200`.",
          "Raw HTML contains exactly `5 figure img` elements.",
          "Raw HTML contains document token literal `share-e2e-figures`."
        ],
        "must_not_observe": [
          "No empty HTML body or `0 figures` state is accepted.",
          "No hydration-only insertion supplies the five figures."
        ]
      }
    }
  ]
}
```

### AC-2: Four images decode and all five remain contained [PRIMARY]

- **GIVEN:** Given the real page in Chromium and WebKit at desktop and mobile viewports,
- **WHEN:** when every figure settles,
- **THEN:** then exactly `4` images have naturalWidth greater than zero, all `5` figure boxes remain in the reader viewport without crop, and the missing figure shows the unavailable fallback.
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** Chromium and WebKit layout engines
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm e2e:web -- --grep "figures decode and stay in column"`

#### Scenario contract

```json
{
  "id": "SC-WEB-010-2",
  "test_tier": "e2e",
  "primary": true,
  "verification_service": "Chromium and WebKit layout engines",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "real image loading is replaced by mocked dimensions",
      "containment assertions are removed",
      "the missing-image fallback is omitted"
    ]
  },
  "evidence": {
    "artifact_type": "screenshot"
  },
  "cases": [
    {
      "start_ref": "viewport_matrix",
      "action": {
        "actor": "test operator",
        "steps": [
          "Open /d/share-e2e-figures in each of four browser and viewport combinations.",
          "Wait for real image load or error completion.",
          "Measure natural dimensions and figure/client bounding boxes."
        ]
      },
      "end_state": {
        "must_observe": [
          "Each of `4 browser-viewport cases` reports exactly `4 images` with naturalWidth greater than `0`.",
          "Each case reports exactly `5 figure boxes` inside the reader and viewport bounds.",
          "Every loaded image aspect-ratio delta is less than `0.02` and the fallback text is `(image unavailable)`."
        ],
        "must_not_observe": [
          "No empty image set or `0 decoded images` state is accepted.",
          "No figure uses a cropped cover box."
        ]
      }
    }
  ]
}
```

### AC-3: Three authorized local assets traverse the real route [PRIMARY]

- **GIVEN:** Given the seeded reference document with three stored local assets,
- **WHEN:** when the browser loads the public reader through the Worker,
- **THEN:** then exactly `3` local asset requests return HTTP `200`, an `image/*` content type, and a non-empty body.
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** Worker asset Route Handler
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm e2e:web -- --grep "three authorized local assets"`

#### Scenario contract

```json
{
  "id": "SC-WEB-010-3",
  "test_tier": "e2e",
  "primary": true,
  "verification_service": "Worker asset Route Handler",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "asset responses are mocked with page.route",
      "one real local asset route is disconnected",
      "the byte-length assertion is omitted"
    ]
  },
  "evidence": {
    "artifact_type": "api_response"
  },
  "cases": [
    {
      "start_ref": "reference_stack",
      "action": {
        "actor": "test operator",
        "steps": [
          "Open the seeded public document through the built Worker.",
          "Record real network responses under /d/share-e2e-figures/assets/.",
          "Read response status, content type, and byte length for each local asset."
        ]
      },
      "end_state": {
        "must_observe": [
          "Exactly `3` asset Route Handler responses are observed.",
          "Each of the `3` responses has status `200` and content type prefix `image/`.",
          "Each asset response body length is greater than `0 bytes`."
        ],
        "must_not_observe": [
          "No empty body (`0 bytes`) is accepted.",
          "No placeholder blob or intercepted asset response appears."
        ]
      }
    }
  ]
}
```

### AC-4: A truly missing blob preserves the document [PRIMARY]

- **GIVEN:** Given one real seeded blob temporarily absent from the filesystem,
- **WHEN:** when the public document hard-reloads,
- **THEN:** then the page remains HTTP `200`, the affected slot renders `(image unavailable)`, and the other `4` figures remain intact.
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** real filesystem and Worker reader
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm e2e:web -- --grep "missing blob preserves the document"`

#### Scenario contract

```json
{
  "id": "SC-WEB-010-4",
  "test_tier": "e2e",
  "primary": true,
  "verification_service": "real filesystem and Worker reader",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the missing blob is simulated by a mock response",
      "the real filesystem rename is omitted",
      "the document fails closed to an empty page"
    ]
  },
  "evidence": {
    "artifact_type": "screenshot"
  },
  "cases": [
    {
      "start_ref": "missing_blob_state",
      "action": {
        "actor": "test operator",
        "steps": [
          "Rename one seeded blob on the real filesystem.",
          "Hard-reload /d/share-e2e-figures through the built Worker.",
          "Assert the fallback and remaining figures, then restore the blob in teardown."
        ]
      },
      "end_state": {
        "must_observe": [
          "The public document response remains status `200`.",
          "Exactly `1` affected slot displays `(image unavailable)`.",
          "Exactly `4` other figure slots remain present and intact."
        ],
        "must_not_observe": [
          "No empty document or `0 remaining figures` state is accepted.",
          "No broken browser image icon replaces the styled fallback."
        ]
      }
    }
  ]
}
```

### AC-5: Asset access is isolated by share token [PRIMARY]

- **GIVEN:** Given one real asset id, its owning token, another valid document token, and a never-issued token,
- **WHEN:** when all three Worker asset URLs are requested anonymously,
- **THEN:** then only the owning pair returns an image with HTTP `200`; both non-owning tokens return the same generic HTTP `404` without metadata leakage.
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** Worker asset authorization boundary
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm e2e:web -- --grep "asset token isolation"`

#### Scenario contract

```json
{
  "id": "SC-WEB-010-5",
  "test_tier": "e2e",
  "primary": true,
  "verification_service": "Worker asset authorization boundary",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "token ownership checks are removed",
      "the cross-document response is mocked",
      "the never-issued case is omitted"
    ]
  },
  "evidence": {
    "artifact_type": "api_response"
  },
  "cases": [
    {
      "start_ref": "asset_token_set",
      "action": {
        "actor": "test operator",
        "steps": [
          "Request the observed asset id under share-e2e-figures.",
          "Request the same id under share-e2e-plain.",
          "Request the same id under share-e2e-never-issued and compare both failure bodies."
        ]
      },
      "end_state": {
        "must_observe": [
          "The owning token response is status `200` with content type prefix `image/`.",
          "The cross-document response is status `404`.",
          "The never-issued response is status `404`, and both 404 bodies equal the literal generic not-found body."
        ],
        "must_not_observe": [
          "No empty authorization matrix (`0 requests`) is accepted.",
          "No asset id, document id, storage path, or token-validity detail appears in either 404 body."
        ]
      }
    }
  ]
}
```

## Test criteria

| ID | Maps to | Boolean criterion | Verify |
|---|---|---|---|
| TC-1 | AC-1 | The anonymous pre-hydration Worker response for share-e2e-figures is HTTP 200 and contains exactly five figure images in raw HTML. | `pnpm e2e:web -- --grep "raw HTML carries five figures"` |
| TC-2 | AC-2 | Chromium and WebKit at 1280x800 and 390x844 decode four images, keep all five figure boxes contained, preserve aspect ratio, and show the unavailable fallback. | `pnpm e2e:web -- --grep "figures decode and stay in column"` |
| TC-3 | AC-3 | The real reader emits exactly three local asset requests, each returning HTTP 200, image content, and a non-empty body. | `pnpm e2e:web -- --grep "three authorized local assets"` |
| TC-4 | AC-4 | Removing one real blob keeps the document at HTTP 200, renders one unavailable fallback, preserves four other figures, and restores the file after the test. | `pnpm e2e:web -- --grep "missing blob preserves the document"` |
| TC-5 | AC-5 | One owned asset request returns an image while cross-document and never-issued token requests return indistinguishable generic HTTP 404 responses without leaks. | `pnpm e2e:web -- --grep "asset token isolation"` |

## Reading list

1. packages/web/next.config.ts [PRIMARY PATTERN]
2. packages/web/e2e/fixtures/reference-flow.ts
3. .spec/prds/web-client/e2e-testing.md
4. .spec/prds/web-client/public-reader.md
5. .spec/prds/web-client/security.md
6. .spec/prds/web-client/ROADMAP.md
7. .spec/prds/web-client/designs/concepts/Public Reader.dc.html
8. .spec/prds/web-client/designs/RESTYLE-MAP.md
9. .spec/prds/web-client/designs/COMPONENT-GAPS.md

## Guardrails

### WRITE-ALLOWED

- packages/web/e2e/reference-flow.spec.ts
- packages/web/e2e/fixtures/reference-flow.ts
- packages/web/e2e/fixtures/share-e2e-figures.ts
- packages/web/e2e/fixtures/assets/**
- packages/web/package.json

### WRITE-PROHIBITED

- packages/web/app/**
- packages/web/components/**
- packages/web/lib/**
- packages/platform/src/**
- packages/platform/migrations/**
- packages/docs-reader/**
- .github/workflows/**
- .spec/**
- **/*.snap

## Code pattern and design

### References

- .spec/prds/web-client/designs/concepts/Public Reader.dc.html
- .spec/prds/web-client/designs/RESTYLE-MAP.md
- .spec/prds/web-client/designs/COMPONENT-GAPS.md

### Pattern

The public reader remains a server-rendered reading column whose figures use contain semantics, accessible captions/fallbacks, and a named full-bleed track.

**Pattern source:** .spec/prds/web-client/designs/concepts/Public Reader.dc.html

### Interaction notes

- None.

**Anti-pattern:** Do not prove layout with snapshots alone, hide broken images, crop with cover, or add client JavaScript to manufacture the fallback.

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
- **Rationale:** This is the App Router public-reader reference flow and needs a real Worker, raw server-rendered HTML, real browsers, real assets, and authorization-boundary assertions.
- **Reviewer:** Use the matching project-local reviewer; use `security-reviewer` for security-boundary changes.

## Evidence gates

- **AC-1:** `pnpm e2e:web -- --grep "raw HTML carries five figures"`
- **AC-2:** `pnpm e2e:web -- --grep "figures decode and stay in column"`
- **AC-3:** `pnpm e2e:web -- --grep "three authorized local assets"`
- **AC-4:** `pnpm e2e:web -- --grep "missing blob preserves the document"`
- **AC-5:** `pnpm e2e:web -- --grep "asset token isolation"`
- **VG-1:** `pnpm --filter @holocron/web run typecheck` — Command exits 0 against the real cold-boot stack.
- **VG-2:** `pnpm --filter @holocron/web run lint` — Command exits 0 against the real cold-boot stack.
- **VG-3:** `pnpm e2e:web -- --grep "raw HTML carries five figures"` — Command exits 0 against the real cold-boot stack.
- **VG-4:** `pnpm e2e:web -- --grep "figures decode and stay in column"` — Command exits 0 against the real cold-boot stack.
- **VG-5:** `pnpm e2e:web -- --grep "three authorized local assets"` — Command exits 0 against the real cold-boot stack.
- **VG-6:** `pnpm e2e:web -- --grep "missing blob preserves the document"` — Command exits 0 against the real cold-boot stack.
- **VG-7:** `pnpm e2e:web -- --grep "asset token isolation"` — Command exits 0 against the real cold-boot stack.
- **VG-8:** `pnpm e2e:web` — Command exits 0 against the real cold-boot stack.
- **VG-9:** `rg -n "page\.route|routeFromHAR|mock|stub|skip\(|test\.skip|describe\.skip|placeholder blob|fake token" packages/web/e2e` — The scan returns no prohibited E2E substitution pattern.

The embedded scenario contract was validated during planning with `validate_scenario.py`; the durable task charter is validated with `~/Projects/brain/scripts/surface/surface charter validate <task-file>`.

## Review criteria

- Every AC has real RED evidence and independently reproducible GREEN evidence.
- Tests exercise the named real service and fail if that integration breaks.
- No core behavior is mocked, stubbed, skipped, or replaced with test-only instrumentation.
- The implementation stays within WRITE-ALLOWED and preserves every critical constraint.
- The reviewer records `APPROVED` or actionable `NEEDS_FIXES` findings tied to evidence.

## Dependencies

### Depends on

- PLAT-001
- PLAT-002
- PLAT-003
- WEB-001
- WEB-002
- WEB-003
- WEB-004
- WEB-005
- WEB-006
- WEB-007
- WEB-008
- WEB-009
- DESIGN-002
- DESIGN-004
- UI-003
- SEC-001

### Blocks

- None.

## Notes

### PRD references

- .spec/prds/web-client/ROADMAP.md#sprint-1
- .spec/prds/web-client/e2e-testing.md#reference-flow
- .spec/prds/web-client/public-reader.md#figures
- .spec/prds/web-client/security.md#share-token-assets

### Capabilities

- CAP-EDGE-01
- CAP-AUTH-02
- CAP-AUTH-05

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "WEB-010",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "reference_stack": {
      "seed_method": "cli",
      "description": "Run the real seed command, Hono origin, built vinext Worker, and Playwright against share-e2e-figures with its five markdown figures and three stored local assets.",
      "records": [
        "document token share-e2e-figures",
        "5 markdown figure references",
        "3 real local document_assets",
        "1 remote image figure",
        "1 deliberately missing image figure",
        "real Hono origin and built vinext Worker"
      ]
    },
    "viewport_matrix": {
      "seed_method": "ui_flow",
      "description": "Open the real public reader in Chromium and WebKit at desktop 1280x800 and mobile 390x844 viewports.",
      "records": [
        "Chromium 1280x800",
        "Chromium 390x844",
        "WebKit 1280x800",
        "WebKit 390x844"
      ]
    },
    "missing_blob_state": {
      "seed_method": "cli",
      "description": "Rename exactly one of the three seeded asset blobs on the real filesystem before a hard reload, retaining the other blobs and restoring it in teardown.",
      "records": [
        "1 temporarily renamed seeded blob",
        "2 remaining local blobs",
        "1 remote image",
        "1 deliberately missing image"
      ]
    },
    "asset_token_set": {
      "seed_method": "public_api",
      "description": "Use one observed seeded asset id with its owning share token, the other valid seeded share token, and one never-issued token through the Worker asset Route Handler.",
      "records": [
        "owning token share-e2e-figures",
        "cross-document token share-e2e-plain",
        "never-issued token share-e2e-never-issued",
        "1 real asset id"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "Given the seeded share-e2e-figures document and the cold-booted real stack, when an anonymous client fetches `/d/share-e2e-figures` without browser hydration, then the Worker returns HTTP `200` and the raw HTML contains exactly `5` figure image elements.",
      "verify": "pnpm e2e:web -- --grep \"raw HTML carries five figures\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-010-1",
        "test_tier": "e2e",
        "primary": true,
        "verification_service": "real vinext Worker HTML response",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the server-rendered figures are removed",
            "the response is replaced by an empty static shell",
            "the origin document is mocked"
          ]
        },
        "evidence": {
          "artifact_type": "api_response"
        },
        "cases": [
          {
            "start_ref": "reference_stack",
            "action": {
              "actor": "test operator",
              "steps": [
                "Cold-boot the real seeded stack with pnpm e2e:web.",
                "Fetch /d/share-e2e-figures anonymously before hydration.",
                "Parse the returned raw HTML and count figure image elements."
              ]
            },
            "end_state": {
              "must_observe": [
                "The anonymous Worker response status is `200`.",
                "Raw HTML contains exactly `5 figure img` elements.",
                "Raw HTML contains document token literal `share-e2e-figures`."
              ],
              "must_not_observe": [
                "No empty HTML body or `0 figures` state is accepted.",
                "No hydration-only insertion supplies the five figures."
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
      "description": "Given the real page in Chromium and WebKit at desktop and mobile viewports, when every figure settles, then exactly `4` images have naturalWidth greater than zero, all `5` figure boxes remain in the reader viewport without crop, and the missing figure shows the unavailable fallback.",
      "verify": "pnpm e2e:web -- --grep \"figures decode and stay in column\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-010-2",
        "test_tier": "e2e",
        "primary": true,
        "verification_service": "Chromium and WebKit layout engines",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "real image loading is replaced by mocked dimensions",
            "containment assertions are removed",
            "the missing-image fallback is omitted"
          ]
        },
        "evidence": {
          "artifact_type": "screenshot"
        },
        "cases": [
          {
            "start_ref": "viewport_matrix",
            "action": {
              "actor": "test operator",
              "steps": [
                "Open /d/share-e2e-figures in each of four browser and viewport combinations.",
                "Wait for real image load or error completion.",
                "Measure natural dimensions and figure/client bounding boxes."
              ]
            },
            "end_state": {
              "must_observe": [
                "Each of `4 browser-viewport cases` reports exactly `4 images` with naturalWidth greater than `0`.",
                "Each case reports exactly `5 figure boxes` inside the reader and viewport bounds.",
                "Every loaded image aspect-ratio delta is less than `0.02` and the fallback text is `(image unavailable)`."
              ],
              "must_not_observe": [
                "No empty image set or `0 decoded images` state is accepted.",
                "No figure uses a cropped cover box."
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
      "description": "Given the seeded reference document with three stored local assets, when the browser loads the public reader through the Worker, then exactly `3` local asset requests return HTTP `200`, an `image/*` content type, and a non-empty body.",
      "verify": "pnpm e2e:web -- --grep \"three authorized local assets\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-010-3",
        "test_tier": "e2e",
        "primary": true,
        "verification_service": "Worker asset Route Handler",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "asset responses are mocked with page.route",
            "one real local asset route is disconnected",
            "the byte-length assertion is omitted"
          ]
        },
        "evidence": {
          "artifact_type": "api_response"
        },
        "cases": [
          {
            "start_ref": "reference_stack",
            "action": {
              "actor": "test operator",
              "steps": [
                "Open the seeded public document through the built Worker.",
                "Record real network responses under /d/share-e2e-figures/assets/.",
                "Read response status, content type, and byte length for each local asset."
              ]
            },
            "end_state": {
              "must_observe": [
                "Exactly `3` asset Route Handler responses are observed.",
                "Each of the `3` responses has status `200` and content type prefix `image/`.",
                "Each asset response body length is greater than `0 bytes`."
              ],
              "must_not_observe": [
                "No empty body (`0 bytes`) is accepted.",
                "No placeholder blob or intercepted asset response appears."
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
      "description": "Given one real seeded blob temporarily absent from the filesystem, when the public document hard-reloads, then the page remains HTTP `200`, the affected slot renders `(image unavailable)`, and the other `4` figures remain intact.",
      "verify": "pnpm e2e:web -- --grep \"missing blob preserves the document\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-010-4",
        "test_tier": "e2e",
        "primary": true,
        "verification_service": "real filesystem and Worker reader",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the missing blob is simulated by a mock response",
            "the real filesystem rename is omitted",
            "the document fails closed to an empty page"
          ]
        },
        "evidence": {
          "artifact_type": "screenshot"
        },
        "cases": [
          {
            "start_ref": "missing_blob_state",
            "action": {
              "actor": "test operator",
              "steps": [
                "Rename one seeded blob on the real filesystem.",
                "Hard-reload /d/share-e2e-figures through the built Worker.",
                "Assert the fallback and remaining figures, then restore the blob in teardown."
              ]
            },
            "end_state": {
              "must_observe": [
                "The public document response remains status `200`.",
                "Exactly `1` affected slot displays `(image unavailable)`.",
                "Exactly `4` other figure slots remain present and intact."
              ],
              "must_not_observe": [
                "No empty document or `0 remaining figures` state is accepted.",
                "No broken browser image icon replaces the styled fallback."
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-5",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "Given one real asset id, its owning token, another valid document token, and a never-issued token, when all three Worker asset URLs are requested anonymously, then only the owning pair returns an image with HTTP `200`; both non-owning tokens return the same generic HTTP `404` without metadata leakage.",
      "verify": "pnpm e2e:web -- --grep \"asset token isolation\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-010-5",
        "test_tier": "e2e",
        "primary": true,
        "verification_service": "Worker asset authorization boundary",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "token ownership checks are removed",
            "the cross-document response is mocked",
            "the never-issued case is omitted"
          ]
        },
        "evidence": {
          "artifact_type": "api_response"
        },
        "cases": [
          {
            "start_ref": "asset_token_set",
            "action": {
              "actor": "test operator",
              "steps": [
                "Request the observed asset id under share-e2e-figures.",
                "Request the same id under share-e2e-plain.",
                "Request the same id under share-e2e-never-issued and compare both failure bodies."
              ]
            },
            "end_state": {
              "must_observe": [
                "The owning token response is status `200` with content type prefix `image/`.",
                "The cross-document response is status `404`.",
                "The never-issued response is status `404`, and both 404 bodies equal the literal generic not-found body."
              ],
              "must_not_observe": [
                "No empty authorization matrix (`0 requests`) is accepted.",
                "No asset id, document id, storage path, or token-validity detail appears in either 404 body."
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
      "description": "The anonymous pre-hydration Worker response for share-e2e-figures is HTTP 200 and contains exactly five figure images in raw HTML.",
      "verify": "pnpm e2e:web -- --grep \"raw HTML carries five figures\"",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "Chromium and WebKit at 1280x800 and 390x844 decode four images, keep all five figure boxes contained, preserve aspect ratio, and show the unavailable fallback.",
      "verify": "pnpm e2e:web -- --grep \"figures decode and stay in column\"",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "The real reader emits exactly three local asset requests, each returning HTTP 200, image content, and a non-empty body.",
      "verify": "pnpm e2e:web -- --grep \"three authorized local assets\"",
      "maps_to_ac": "AC-3"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "primary": false,
      "description": "Removing one real blob keeps the document at HTTP 200, renders one unavailable fallback, preserves four other figures, and restores the file after the test.",
      "verify": "pnpm e2e:web -- --grep \"missing blob preserves the document\"",
      "maps_to_ac": "AC-4"
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "primary": false,
      "description": "One owned asset request returns an image while cross-document and never-issued token requests return indistinguishable generic HTTP 404 responses without leaks.",
      "verify": "pnpm e2e:web -- --grep \"asset token isolation\"",
      "maps_to_ac": "AC-5"
    }
  ]
}
-->

</details>
