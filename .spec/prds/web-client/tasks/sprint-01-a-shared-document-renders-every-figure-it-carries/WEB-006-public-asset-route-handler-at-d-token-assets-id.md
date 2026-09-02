# Task WEB-006: Public asset Route Handler at `/d/[token]/assets/[id]`
> Status: ✅ Completed
> Completed: 2026-09-02T02:24:57Z

## What this does

The built Worker streams only the requested shared document's asset bytes through `/d/[token]/assets/[id]`, with correct headers and no leakage across tokens.

## Why

PRD references: .spec/prds/web-client/06-uc-read.md#uc-read-01, .spec/prds/web-client/10-technical-requirements/04-api-design.md, .spec/prds/web-client/10-technical-requirements/10-routing.md, .spec/prds/web-client/10-technical-requirements/09-capability-chains.md#cap-edge-01, .spec/prds/web-client/11-e2e-testing-criteria.md#uc-read-01

## How to verify

`E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-asset-route.spec.ts --grep 'streams seeded asset bytes'`

## Scope

- packages/web/app/(public)/d/[token]/assets/[id]/route.ts
- packages/web/e2e/public-asset-route.spec.ts

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 01](./SPRINT.md)
> Status: Backlog
> Assignee: `nextjs-implementer`
> Priority: Not specified
> Points: 5
> Wave: C
> Task type: FEATURE
> Proposed by: `nextjs-planner`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Runtime commands

- **Test:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-asset-route.spec.ts --grep 'streams seeded asset bytes'`
- **Typecheck:** `pnpm --filter @holocron/web typecheck`
- **Lint:** `pnpm --filter @holocron/web lint`

## Outcome

The built Worker streams only the requested shared document's asset bytes through `/d/[token]/assets/[id]`, with correct headers and no leakage across tokens.

## Critical constraints

- Do not call `/blobs/:id`, expose blob paths, or synthesize image responses.
- Do not forward origin `Cache-Control: no-store`; the public route owns its response headers.
- Do not buffer the asset into a placeholder or test-only fixture; stream the real origin response body.
- Do not validate only a token or only an asset ID; preserve origin token-and-asset ownership enforcement.
- Do not mock the missing-blob case; use an owned non-production blob and restore it deterministically.

## Done when

- [ ] AC-1: The route streams the real origin bytes with its image MIME type and matching content length.
- [ ] AC-2: It discards the origin no-store header and emits the route-owned 60-second public cache-header pair without cookies.
- [ ] AC-3: The Worker returns a non-200 response with no image bytes and never exposes the other document's blob.
- [ ] AC-4: The route returns a non-200 response with no substituted bytes while the remaining four figures still load and the existing CSS unavailable fallback appears.
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Specification

**Objective:** PRD references: .spec/prds/web-client/06-uc-read.md#uc-read-01, .spec/prds/web-client/10-technical-requirements/04-api-design.md, .spec/prds/web-client/10-technical-requirements/10-routing.md, .spec/prds/web-client/10-technical-requirements/09-capability-chains.md#cap-edge-01, .spec/prds/web-client/11-e2e-testing-criteria.md#uc-read-01

**Success state:** The built Worker streams only the requested shared document's asset bytes through `/d/[token]/assets/[id]`, with correct headers and no leakage across tokens.

## Acceptance criteria

### AC-1: The route streams the real origin bytes with its image MIME type and matching content length. [PRIMARY]

- **GIVEN:** A real public document has three seeded asset rows and blob bytes.
- **WHEN:** An anonymous client requests one `/d/share-e2e-figures/assets/<id>` URL from the built Worker.
- **THEN:** The route streams the real origin bytes with its image MIME type and matching content length.
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** built vinext Worker -> CF Access origin client -> real Hono asset route -> real Postgres and blob store
- **TDD_STATE:** `none`
- **VERIFY:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-asset-route.spec.ts --grep 'streams seeded asset bytes'`

#### Scenario contract

```json
{
  "id": "SC-WEB-006-1",
  "test_tier": "e2e",
  "primary": true,
  "verification_service": "built vinext Worker -> CF Access origin client -> real Hono asset route -> real Postgres and blob store",
  "topology": "single-node",
  "start_ref": "shared_asset_document",
  "negative_control": {
    "would_fail_if": [
      "the route returns placeholder bytes",
      "the origin response is mocked",
      "the blob stream is disconnected",
      "the asset route is an empty static response"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "shared_asset_document",
      "action": {
        "actor": "test operator",
        "steps": [
          "Read one seeded asset id and blob path from Postgres.",
          "Request it through the built Worker.",
          "Hash response bytes and the real blob file with SHA-256."
        ]
      },
      "end_state": {
        "must_observe": [
          "Worker response status equals `200`.",
          "Header matches `Content-Type:image/*`.",
          "`response.sha256 === blob.sha256` and both digests match `[a-f0-9]{64}`."
        ],
        "must_not_observe": [
          "Response length is not empty or zero (`content_length > 0`).",
          "No HTML error or placeholder bytes are returned.",
          "No `0-byte response` start state is accepted."
        ]
      }
    }
  ]
}
```

### AC-2: It discards the origin no-store header and emits the route-owned 60-second public cache-header pair without cookies. [PRIMARY]

- **GIVEN:** The Hono origin emits `Cache-Control: no-store` for its private-side asset response.
- **WHEN:** The Worker route proxies a valid asset.
- **THEN:** It discards the origin no-store header and emits the route-owned 60-second public cache-header pair without cookies.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** built vinext Worker -> real Hono asset route
- **TDD_STATE:** `none`
- **VERIFY:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-asset-route.spec.ts --grep 'replaces origin no-store with public cache headers'`

#### Scenario contract

```json
{
  "id": "SC-WEB-006-2",
  "test_tier": "integration",
  "primary": true,
  "verification_service": "built vinext Worker -> real Hono asset route",
  "topology": "single-node",
  "start_ref": "shared_asset_document",
  "negative_control": {
    "would_fail_if": [
      "origin headers are forwarded unchanged",
      "the Worker policy is replaced by an empty stub",
      "cache-header rewriting is disconnected"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "shared_asset_document",
      "action": {
        "actor": "test operator",
        "steps": [
          "Request one seeded asset with raw HTTP.",
          "Capture origin and Worker response headers.",
          "Compare exact cache and session-bearing headers."
        ]
      },
      "end_state": {
        "must_observe": [
          "Header equals `Cache-Control: public, max-age=60, s-maxage=60`.",
          "Header equals `Cloudflare-CDN-Cache-Control: max-age=60`.",
          "Session-bearing header count equals `0`."
        ],
        "must_not_observe": [
          "No empty header capture (`header_count === 0`) is accepted.",
          "`Cache-Control: no-store`, `Set-Cookie`, and `Vary: Cookie` are absent.",
          "No default cache policy replaces the exact `60` second pair."
        ]
      }
    }
  ]
}
```

### AC-3: The Worker returns a non-200 response with no image bytes and never exposes the other document's blob. [PRIMARY]

- **GIVEN:** A real asset ID belongs to `share-e2e-figures` and `share-e2e-plain` is a different valid public token.
- **WHEN:** The client asks for that asset under `/d/share-e2e-plain/assets/<id>`.
- **THEN:** The Worker returns a non-200 response with no image bytes and never exposes the other document's blob.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** built vinext Worker -> real Hono -> real Postgres
- **TDD_STATE:** `none`
- **VERIFY:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-asset-route.spec.ts --grep 'denies cross-token asset read'`

#### Scenario contract

```json
{
  "id": "SC-WEB-006-3",
  "test_tier": "integration",
  "primary": true,
  "verification_service": "built vinext Worker -> real Hono -> real Postgres",
  "topology": "single-node",
  "start_ref": "other_public_document",
  "negative_control": {
    "would_fail_if": [
      "the route validates only asset id and omits token ownership",
      "the origin ownership call is disconnected",
      "a mock non-200 body contains image bytes"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "other_public_document",
      "action": {
        "actor": "test operator",
        "steps": [
          "Read an asset owned by `share-e2e-figures` from Postgres.",
          "Request it under `/d/share-e2e-plain/assets/<id>`.",
          "Capture status, byte count, content type, and digest."
        ]
      },
      "end_state": {
        "must_observe": [
          "Cross-token status equals `404`.",
          "Cross-token image byte count equals `0`.",
          "Cross-token digest does not equal `source_asset.sha256`."
        ],
        "must_not_observe": [
          "No empty request run (`0 requests`) is accepted.",
          "No status `200` or source SHA-256 appears.",
          "No image content type is returned."
        ]
      }
    }
  ]
}
```

### AC-4: The route returns a non-200 response with no substituted bytes while the remaining four figures still load and the existing CSS unavailable fallback appears. [PRIMARY]

- **GIVEN:** The database row exists but one owned non-production blob is temporarily unavailable.
- **WHEN:** The Worker requests that asset and a browser reloads the document.
- **THEN:** The route returns a non-200 response with no substituted bytes while the remaining four figures still load and the existing CSS unavailable fallback appears.
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** built vinext Worker -> real Hono -> real Postgres and blob store
- **TDD_STATE:** `none`
- **VERIFY:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-asset-route.spec.ts --grep 'fails closed for missing blob and preserves other figures'`

#### Scenario contract

```json
{
  "id": "SC-WEB-006-4",
  "test_tier": "e2e",
  "primary": true,
  "verification_service": "built vinext Worker -> real Hono -> real Postgres and blob store",
  "topology": "single-node",
  "start_ref": "missing_blob",
  "negative_control": {
    "would_fail_if": [
      "the route returns cached or placeholder bytes",
      "all figures become an empty error state",
      "the missing blob is simulated by mocked fetch"
    ]
  },
  "evidence": {
    "artifact_type": "screenshot",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "missing_blob",
      "action": {
        "actor": "test operator",
        "steps": [
          "Move one owned blob on the real filesystem.",
          "Reload through the Worker and capture the response.",
          "Count images and fallback text, then restore and checksum the blob."
        ]
      },
      "end_state": {
        "must_observe": [
          "Missing asset status satisfies `status !== 200`.",
          "Loaded image count equals `4`.",
          "Fallback `(image unavailable)` occurs `1` time and restored checksum equals `original.sha256`."
        ],
        "must_not_observe": [
          "No empty figure result (`0 figures`) is accepted.",
          "No fake response or `5 failed images` state is observed.",
          "No un-restored blob remains."
        ]
      }
    }
  ]
}
```

## Test criteria

| ID | Maps to | Boolean criterion | Verify |
|---|---|---|---|
| TC-1 | AC-1 | The Worker response streams real seeded blob bytes with matching MIME type and hash. | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-asset-route.spec.ts --grep 'streams seeded asset bytes'` |
| TC-2 | AC-2 | The public asset route replaces origin no-store with the exact public cache policy and emits no session-bearing headers. | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-asset-route.spec.ts --grep 'replaces origin no-store with public cache headers'` |
| TC-3 | AC-3 | A valid token cannot fetch another document's asset ID and receives no image bytes. | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-asset-route.spec.ts --grep 'denies cross-token asset read'` |
| TC-4 | AC-4 | A missing real blob fails closed without corrupting other figure delivery and is restored after the test. | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-asset-route.spec.ts --grep 'fails closed for missing blob and preserves other figures'` |

## Reading list

1. packages/platform/src/http/hono-app.ts [PRIMARY PATTERN]
2. packages/platform/src/http/article.ts
3. packages/web/lib/public-reader/origin.ts
4. packages/web/lib/share-token.ts
5. .spec/prds/web-client/10-technical-requirements/10-routing.md

## Guardrails

### WRITE-ALLOWED

- packages/web/app/(public)/d/[token]/assets/[id]/route.ts
- packages/web/e2e/public-asset-route.spec.ts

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
- **Rationale:** This assignment is the specialist proposal recorded for WEB-006.
- **Reviewer:** Use the matching project-local reviewer; use `security-reviewer` for security-boundary changes.

## Evidence gates

- **AC-1:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-asset-route.spec.ts --grep 'streams seeded asset bytes'`
- **AC-2:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-asset-route.spec.ts --grep 'replaces origin no-store with public cache headers'`
- **AC-3:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-asset-route.spec.ts --grep 'denies cross-token asset read'`
- **AC-4:** `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-asset-route.spec.ts --grep 'fails closed for missing blob and preserves other figures'`
- **Gate 1:** `Record RED evidence that the route is absent before implementation.` — Command exits 0 and proves its named real-service path.
- **Gate 2:** `Run all four real-service Playwright/API cases against built Worker, Hono, Postgres, and blob store.` — Command exits 0 and proves its named real-service path.
- **Gate 3:** `Capture SHA-256 comparison for a streamed response and byte-count proof for denials.` — Command exits 0 and proves its named real-service path.
- **Gate 4:** `Restore the exact blob after the missing-blob scenario and verify its checksum.` — Command exits 0 and proves its named real-service path.
- **Gate 5:** `pnpm --filter @holocron/web typecheck` — Command exits 0 and proves its named real-service path.
- **Gate 6:** `pnpm --filter @holocron/web lint` — Command exits 0 and proves its named real-service path.
- **Gate 7:** `git diff --name-only must be a subset of allowed_files.` — Command exits 0 and proves its named real-service path.
- **Gate 8:** `python3 ~/Projects/brain/tools/validate_scenario.py < WEB-006 contract JSON` — Command exits 0 and proves its named real-service path.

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
- .spec/prds/web-client/10-technical-requirements/04-api-design.md
- .spec/prds/web-client/10-technical-requirements/10-routing.md
- .spec/prds/web-client/10-technical-requirements/09-capability-chains.md#cap-edge-01
- .spec/prds/web-client/11-e2e-testing-criteria.md#uc-read-01

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "WEB-006",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "shared_asset_document": {
      "seed_method": "migration_fixture",
      "records": [
        "public `share-e2e-figures` document",
        "three real document_assets rows",
        "blob-store bytes and recorded MIME types"
      ],
      "description": "The source token and asset IDs come from actual seeded Postgres rows, not hardcoded response bytes."
    },
    "other_public_document": {
      "seed_method": "migration_fixture",
      "records": [
        "public `share-e2e-plain` document"
      ],
      "description": "A different valid token used to prove token ownership."
    },
    "missing_blob": {
      "seed_method": "cli",
      "records": [
        "one asset row whose content hash remains in Postgres"
      ],
      "description": "A real blob-store absence, not a mocked origin failure."
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "The route streams the real origin bytes with its image MIME type and matching content length.",
      "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-asset-route.spec.ts --grep 'streams seeded asset bytes'",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-006-1",
        "test_tier": "e2e",
        "primary": true,
        "verification_service": "built vinext Worker -> CF Access origin client -> real Hono asset route -> real Postgres and blob store",
        "topology": "single-node",
        "start_ref": "shared_asset_document",
        "negative_control": {
          "would_fail_if": [
            "the route returns placeholder bytes",
            "the origin response is mocked",
            "the blob stream is disconnected",
            "the asset route is an empty static response"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "shared_asset_document",
            "action": {
              "actor": "test operator",
              "steps": [
                "Read one seeded asset id and blob path from Postgres.",
                "Request it through the built Worker.",
                "Hash response bytes and the real blob file with SHA-256."
              ]
            },
            "end_state": {
              "must_observe": [
                "Worker response status equals `200`.",
                "Header matches `Content-Type:image/*`.",
                "`response.sha256 === blob.sha256` and both digests match `[a-f0-9]{64}`."
              ],
              "must_not_observe": [
                "Response length is not empty or zero (`content_length > 0`).",
                "No HTML error or placeholder bytes are returned.",
                "No `0-byte response` start state is accepted."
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
      "description": "It discards the origin no-store header and emits the route-owned 60-second public cache-header pair without cookies.",
      "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-asset-route.spec.ts --grep 'replaces origin no-store with public cache headers'",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-006-2",
        "test_tier": "integration",
        "primary": true,
        "verification_service": "built vinext Worker -> real Hono asset route",
        "topology": "single-node",
        "start_ref": "shared_asset_document",
        "negative_control": {
          "would_fail_if": [
            "origin headers are forwarded unchanged",
            "the Worker policy is replaced by an empty stub",
            "cache-header rewriting is disconnected"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "shared_asset_document",
            "action": {
              "actor": "test operator",
              "steps": [
                "Request one seeded asset with raw HTTP.",
                "Capture origin and Worker response headers.",
                "Compare exact cache and session-bearing headers."
              ]
            },
            "end_state": {
              "must_observe": [
                "Header equals `Cache-Control: public, max-age=60, s-maxage=60`.",
                "Header equals `Cloudflare-CDN-Cache-Control: max-age=60`.",
                "Session-bearing header count equals `0`."
              ],
              "must_not_observe": [
                "No empty header capture (`header_count === 0`) is accepted.",
                "`Cache-Control: no-store`, `Set-Cookie`, and `Vary: Cookie` are absent.",
                "No default cache policy replaces the exact `60` second pair."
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
      "description": "The Worker returns a non-200 response with no image bytes and never exposes the other document's blob.",
      "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-asset-route.spec.ts --grep 'denies cross-token asset read'",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-006-3",
        "test_tier": "integration",
        "primary": true,
        "verification_service": "built vinext Worker -> real Hono -> real Postgres",
        "topology": "single-node",
        "start_ref": "other_public_document",
        "negative_control": {
          "would_fail_if": [
            "the route validates only asset id and omits token ownership",
            "the origin ownership call is disconnected",
            "a mock non-200 body contains image bytes"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "other_public_document",
            "action": {
              "actor": "test operator",
              "steps": [
                "Read an asset owned by `share-e2e-figures` from Postgres.",
                "Request it under `/d/share-e2e-plain/assets/<id>`.",
                "Capture status, byte count, content type, and digest."
              ]
            },
            "end_state": {
              "must_observe": [
                "Cross-token status equals `404`.",
                "Cross-token image byte count equals `0`.",
                "Cross-token digest does not equal `source_asset.sha256`."
              ],
              "must_not_observe": [
                "No empty request run (`0 requests`) is accepted.",
                "No status `200` or source SHA-256 appears.",
                "No image content type is returned."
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
      "description": "The route returns a non-200 response with no substituted bytes while the remaining four figures still load and the existing CSS unavailable fallback appears.",
      "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-asset-route.spec.ts --grep 'fails closed for missing blob and preserves other figures'",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-006-4",
        "test_tier": "e2e",
        "primary": true,
        "verification_service": "built vinext Worker -> real Hono -> real Postgres and blob store",
        "topology": "single-node",
        "start_ref": "missing_blob",
        "negative_control": {
          "would_fail_if": [
            "the route returns cached or placeholder bytes",
            "all figures become an empty error state",
            "the missing blob is simulated by mocked fetch"
          ]
        },
        "evidence": {
          "artifact_type": "screenshot",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "missing_blob",
            "action": {
              "actor": "test operator",
              "steps": [
                "Move one owned blob on the real filesystem.",
                "Reload through the Worker and capture the response.",
                "Count images and fallback text, then restore and checksum the blob."
              ]
            },
            "end_state": {
              "must_observe": [
                "Missing asset status satisfies `status !== 200`.",
                "Loaded image count equals `4`.",
                "Fallback `(image unavailable)` occurs `1` time and restored checksum equals `original.sha256`."
              ],
              "must_not_observe": [
                "No empty figure result (`0 figures`) is accepted.",
                "No fake response or `5 failed images` state is observed.",
                "No un-restored blob remains."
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
      "description": "The Worker response streams real seeded blob bytes with matching MIME type and hash.",
      "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-asset-route.spec.ts --grep 'streams seeded asset bytes'",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "The public asset route replaces origin no-store with the exact public cache policy and emits no session-bearing headers.",
      "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-asset-route.spec.ts --grep 'replaces origin no-store with public cache headers'",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "A valid token cannot fetch another document's asset ID and receives no image bytes.",
      "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-asset-route.spec.ts --grep 'denies cross-token asset read'",
      "maps_to_ac": "AC-3"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "primary": false,
      "description": "A missing real blob fails closed without corrupting other figure delivery and is restored after the test.",
      "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web exec playwright test e2e/public-asset-route.spec.ts --grep 'fails closed for missing blob and preserves other figures'",
      "maps_to_ac": "AC-4"
    }
  ]
}
-->

</details>
