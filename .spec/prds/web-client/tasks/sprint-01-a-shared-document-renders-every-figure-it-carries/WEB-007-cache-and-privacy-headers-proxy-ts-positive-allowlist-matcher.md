# Task WEB-007: Cache and privacy headers + `proxy.ts` positive-allowlist matcher
> Status: 🟡 In Progress
> Updated: 2026-09-01T06:53:46Z

## What this does

Public document 200 and 404 responses carry exact 60-second cache headers, remain identity-free, and stay outside the protected-route matcher.

## Why

PRD references: .spec/prds/web-client/10-technical-requirements/10-routing.md, .spec/prds/web-client/10-technical-requirements/08-technical-risks.md, .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/SPRINT.md

## How to verify

`node packages/web/scripts/verify-public-cache.mjs --case document-200`

## Scope

- packages/web/next.config.ts
- packages/web/proxy.ts
- packages/web/scripts/verify-public-cache.mjs

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 01](./SPRINT.md)
> Status: Backlog
> Assignee: `cloudflare-workers-implementer`
> Priority: Not specified
> Points: 3
> Wave: B
> Task type: FEATURE
> Proposed by: `cloudflare-workers-planner`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Runtime commands

- **Test:** `node packages/web/scripts/verify-public-cache.mjs --case document-200`
- **Typecheck:** `pnpm --filter @holocron/web typecheck`
- **Lint:** `See Evidence Gates.`

## Outcome

Public document 200 and 404 responses carry exact 60-second cache headers, remain identity-free, and stay outside the protected-route matcher.

## Critical constraints

- Set `Cache-Control: public, max-age=60, s-maxage=60` and `Cloudflare-CDN-Cache-Control: max-age=60` exactly on public document 200 and 404 responses.
- Errors and authenticated routes stay `Cache-Control: no-store`; only public 200/404 documents may enter `caches.default`.
- Use a positive `proxy.ts` matcher. Do not use a negative lookahead or add test-only matcher branches.
- No mocked Cache API, mocked origin, stubbed headers, skipped scenarios, fake success, or deployment.

## Done when

- [ ] AC-1: GIVEN the seeded public document WHEN it returns HTTP 200 through workerd THEN it carries both exact required cache headers.
- [ ] AC-2: GIVEN the real invalid-token public route WHEN it returns HTTP 404 through workerd THEN it retains the exact cache-header pair and remains HTTP 404.
- [ ] AC-3: GIVEN an anonymous real public-reader request WHEN its response headers are inspected THEN the HTTP 200 response has no Set-Cookie or Vary header.
- [ ] AC-4: GIVEN the real origin is unavailable WHEN workerd serves the public route THEN it returns HTTP 502 with no-store and the positive matcher leaves `/d/**` outside protected-path handling.
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Specification

**Objective:** PRD references: .spec/prds/web-client/10-technical-requirements/10-routing.md, .spec/prds/web-client/10-technical-requirements/08-technical-risks.md, .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/SPRINT.md

**Success state:** Public document 200 and 404 responses carry exact 60-second cache headers, remain identity-free, and stay outside the protected-route matcher.

## Acceptance criteria

### AC-1: GIVEN the seeded public document WHEN it returns HTTP 200 through workerd THEN it carries both exact required cache headers. [PRIMARY]

- **GIVEN:** the seeded public document
- **WHEN:** it returns HTTP 200 through workerd
- **THEN:** it carries both exact required cache headers.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** local Cloudflare workerd plus real seeded origin
- **TDD_STATE:** `none`
- **VERIFY:** `node packages/web/scripts/verify-public-cache.mjs --case document-200`

#### Scenario contract

```json
{
  "id": "SC-WEB-007-1",
  "use_case_ref": "UC-READ-01",
  "ac_ref": "AC-1",
  "primary": true,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "local Cloudflare workerd plus real seeded origin",
  "cases": [
    {
      "start_ref": "seeded_public_reader",
      "action": {
        "actor": "cli_user",
        "steps": [
          "`pnpm seed:e2e --json`",
          "`bun packages/platform/src/index.ts`",
          "`pnpm --filter @holocron/web build:worker`",
          "`pnpm --filter @holocron/web dev:worker`",
          "`node packages/web/scripts/verify-public-cache.mjs --case document-200`"
        ]
      },
      "end_state": {
        "must_observe": [
          "`HTTP 200`",
          "`Cache-Control: public, max-age=60, s-maxage=60`",
          "`Cloudflare-CDN-Cache-Control: max-age=60`"
        ],
        "must_not_observe": [
          "`Cache-Control: no-store`",
          "`Cache-Control: private`",
          "`HTTP 500`",
          "`seeded document body: empty`",
          "`static cache header fixture`"
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "Next dynamic-page defaults override the required headers",
      "the request bypasses real workerd",
      "the verifier returns mocked header values"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "topology": "single-node"
}
```

### AC-2: GIVEN the real invalid-token public route WHEN it returns HTTP 404 through workerd THEN it retains the exact cache-header pair and remains HTTP 404.

- **GIVEN:** the real invalid-token public route
- **WHEN:** it returns HTTP 404 through workerd
- **THEN:** it retains the exact cache-header pair and remains HTTP 404.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** local Cloudflare workerd plus real seeded origin
- **TDD_STATE:** `none`
- **VERIFY:** `node packages/web/scripts/verify-public-cache.mjs --case document-404`

#### Scenario contract

```json
{
  "id": "SC-WEB-007-2",
  "use_case_ref": "UC-READ-01",
  "ac_ref": "AC-2",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "local Cloudflare workerd plus real seeded origin",
  "cases": [
    {
      "start_ref": "seeded_public_reader",
      "action": {
        "actor": "cli_user",
        "steps": [
          "`pnpm seed:e2e --json`",
          "`bun packages/platform/src/index.ts`",
          "`pnpm --filter @holocron/web build:worker`",
          "`pnpm --filter @holocron/web dev:worker`",
          "`node packages/web/scripts/verify-public-cache.mjs --case document-404`"
        ]
      },
      "end_state": {
        "must_observe": [
          "`HTTP 404`",
          "`Cache-Control: public, max-age=60, s-maxage=60`",
          "`Cloudflare-CDN-Cache-Control: max-age=60`"
        ],
        "must_not_observe": [
          "`HTTP 200`",
          "`Cache-Control: no-store`",
          "`HTTP 502`",
          "`empty 404 body`",
          "`invalid token rendered as static placeholder`"
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "the not-found UI is returned with HTTP 200",
      "the 404 response loses the required cache policy",
      "a hardcoded or mocked 404 replaces the real invalid-token branch"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "topology": "single-node"
}
```

### AC-3: GIVEN an anonymous real public-reader request WHEN its response headers are inspected THEN the HTTP 200 response has no Set-Cookie or Vary header.

- **GIVEN:** an anonymous real public-reader request
- **WHEN:** its response headers are inspected
- **THEN:** the HTTP 200 response has no Set-Cookie or Vary header.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** local Cloudflare workerd plus real seeded origin
- **TDD_STATE:** `none`
- **VERIFY:** `node packages/web/scripts/verify-public-cache.mjs --case public-privacy`

#### Scenario contract

```json
{
  "id": "SC-WEB-007-3",
  "use_case_ref": "UC-READ-01",
  "ac_ref": "AC-3",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "local Cloudflare workerd plus real seeded origin",
  "cases": [
    {
      "start_ref": "seeded_public_reader",
      "action": {
        "actor": "cli_user",
        "steps": [
          "`pnpm seed:e2e --json`",
          "`bun packages/platform/src/index.ts`",
          "`pnpm --filter @holocron/web build:worker`",
          "`pnpm --filter @holocron/web dev:worker`",
          "`node packages/web/scripts/verify-public-cache.mjs --case public-privacy`"
        ]
      },
      "end_state": {
        "must_observe": [
          "`HTTP 200`",
          "`set-cookie: absent`",
          "`vary: absent`"
        ],
        "must_not_observe": [
          "`Set-Cookie:`",
          "`Vary:`",
          "`HTTP 401`",
          "`public document body: empty`",
          "`static header fixture`"
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "a session read adds identity-specific response state",
      "the public response varies by request identity",
      "an empty or static public document passes without the seeded origin",
      "a mock header object replaces the real Worker response",
      "the check substitutes an in-memory header object"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "topology": "single-node"
}
```

### AC-4: GIVEN the real origin is unavailable WHEN workerd serves the public route THEN it returns HTTP 502 with no-store and the positive matcher leaves `/d/**` outside protected-path handling.

- **GIVEN:** the real origin is unavailable
- **WHEN:** workerd serves the public route
- **THEN:** it returns HTTP 502 with no-store and the positive matcher leaves `/d/**` outside protected-path handling.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** local Cloudflare workerd plus stopped real origin
- **TDD_STATE:** `none`
- **VERIFY:** `node packages/web/scripts/verify-public-cache.mjs --case origin-502-and-public-matcher`

#### Scenario contract

```json
{
  "id": "SC-WEB-007-4",
  "use_case_ref": "UC-READ-01",
  "ac_ref": "AC-4",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "local Cloudflare workerd plus stopped real origin",
  "cases": [
    {
      "start_ref": "origin_unavailable",
      "action": {
        "actor": "cli_user",
        "steps": [
          "`pnpm --filter @holocron/web build:worker`",
          "`pnpm --filter @holocron/web dev:worker`",
          "`node packages/web/scripts/verify-public-cache.mjs --case origin-502-and-public-matcher`"
        ]
      },
      "end_state": {
        "must_observe": [
          "`HTTP 502`",
          "`Cache-Control: no-store`",
          "`public-path-matcher: excluded`"
        ],
        "must_not_observe": [
          "`Cloudflare-CDN-Cache-Control: max-age=60`",
          "`HTTP 200`",
          "`cached-error`",
          "`origin-error body: empty`",
          "`static matcher result`"
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "a transient origin failure enters the public cache",
      "a broad negative-lookahead matcher captures `/d/**`",
      "an empty or static route result passes without disconnecting the real origin",
      "a stubbed origin failure or mocked Cache API reports success",
      "the verifier fakes origin failure or cache observations"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "topology": "single-node"
}
```

## Test criteria

| ID | Maps to | Boolean criterion | Verify |
|---|---|---|---|
| TC-1 | AC-1 | Real HTTP 200 document responses carry the exact public 60-second cache policy. | `node packages/web/scripts/verify-public-cache.mjs --case document-200` |
| TC-2 | AC-2 | Real HTTP 404 document responses carry the exact public 60-second cache policy. | `node packages/web/scripts/verify-public-cache.mjs --case document-404` |
| TC-3 | AC-3 | Real anonymous HTTP 200 document responses contain neither Set-Cookie nor Vary. | `node packages/web/scripts/verify-public-cache.mjs --case public-privacy` |
| TC-4 | AC-4 | A real origin outage returns HTTP 502 no-store and excludes the public route from protected matching. | `node packages/web/scripts/verify-public-cache.mjs --case origin-502-and-public-matcher` |

## Reading list

1. See the task PRD references and the existing files named in Scope. [PRIMARY PATTERN]

## Guardrails

### WRITE-ALLOWED

- packages/web/next.config.ts
- packages/web/proxy.ts
- packages/web/scripts/verify-public-cache.mjs

### WRITE-PROHIBITED

- packages/platform/**
- packages/web/app/(public)/d/[token]/page.tsx
- packages/web/app/(public)/d/[token]/assets/[id]/route.ts
- packages/web/lib/env.server.ts
- packages/web/package.json
- pnpm-lock.yaml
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

- **Implementer:** `cloudflare-workers-implementer`
- **Planner provenance:** `cloudflare-workers-planner`
- **Rationale:** This assignment is the specialist proposal recorded for WEB-007.
- **Reviewer:** Use the matching project-local reviewer; use `security-reviewer` for security-boundary changes.

## Evidence gates

- **AC-1:** `node packages/web/scripts/verify-public-cache.mjs --case document-200`
- **AC-2:** `node packages/web/scripts/verify-public-cache.mjs --case document-404`
- **AC-3:** `node packages/web/scripts/verify-public-cache.mjs --case public-privacy`
- **AC-4:** `node packages/web/scripts/verify-public-cache.mjs --case origin-502-and-public-matcher`
- **Gate 2:** `pnpm --filter @holocron/web typecheck` — Command exits 0 and proves its named real-service path.
- **Gate 3:** `pnpm --filter @holocron/web build:worker` — Command exits 0 and proves its named real-service path.
- **Gate 4:** `node packages/web/scripts/verify-public-cache.mjs --case document-200` — Command exits 0 and proves its named real-service path.
- **Gate 5:** `node packages/web/scripts/verify-public-cache.mjs --case document-404` — Command exits 0 and proves its named real-service path.
- **Gate 6:** `node packages/web/scripts/verify-public-cache.mjs --case public-privacy` — Command exits 0 and proves its named real-service path.
- **Gate 7:** `node packages/web/scripts/verify-public-cache.mjs --case origin-502-and-public-matcher` — Command exits 0 and proves its named real-service path.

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

### Blocks

- None.

## Notes

### PRD references

- .spec/prds/web-client/10-technical-requirements/10-routing.md
- .spec/prds/web-client/10-technical-requirements/08-technical-risks.md
- .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/SPRINT.md

### Capabilities

- **CAP-EDGE-01** (implements) — Public document responses have a bounded 60-second cache policy.
- **CAP-AUTH-02** (preserves) — Anonymous public-reader responses have no cookie or Vary identity state.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "WEB-007",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "seeded_public_reader": {
      "description": "A non-production Postgres database seeded through `pnpm seed:e2e --json`, real origin on port 4111, and real local Worker on port 8788.",
      "seed_method": "cli",
      "records": [
        "`share-e2e-figures` returns a public document",
        "`share-e2e-neverminted` reaches the real public 404 branch",
        "`pnpm --filter @holocron/web dev:worker` serves port 8788"
      ]
    },
    "origin_unavailable": {
      "description": "The same seeded stack after the real origin process has stopped while the Worker remains running.",
      "seed_method": "cli",
      "records": [
        "`bun packages/platform/src/index.ts` is not listening",
        "`http://127.0.0.1:8788/d/share-e2e-figures` remains reachable"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the seeded public document WHEN it returns HTTP 200 through workerd THEN it carries both exact required cache headers.",
      "verify": "node packages/web/scripts/verify-public-cache.mjs --case document-200",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-007-1",
        "use_case_ref": "UC-READ-01",
        "ac_ref": "AC-1",
        "primary": true,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "local Cloudflare workerd plus real seeded origin",
        "cases": [
          {
            "start_ref": "seeded_public_reader",
            "action": {
              "actor": "cli_user",
              "steps": [
                "`pnpm seed:e2e --json`",
                "`bun packages/platform/src/index.ts`",
                "`pnpm --filter @holocron/web build:worker`",
                "`pnpm --filter @holocron/web dev:worker`",
                "`node packages/web/scripts/verify-public-cache.mjs --case document-200`"
              ]
            },
            "end_state": {
              "must_observe": [
                "`HTTP 200`",
                "`Cache-Control: public, max-age=60, s-maxage=60`",
                "`Cloudflare-CDN-Cache-Control: max-age=60`"
              ],
              "must_not_observe": [
                "`Cache-Control: no-store`",
                "`Cache-Control: private`",
                "`HTTP 500`",
                "`seeded document body: empty`",
                "`static cache header fixture`"
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "Next dynamic-page defaults override the required headers",
            "the request bypasses real workerd",
            "the verifier returns mocked header values"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "topology": "single-node"
      }
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the real invalid-token public route WHEN it returns HTTP 404 through workerd THEN it retains the exact cache-header pair and remains HTTP 404.",
      "verify": "node packages/web/scripts/verify-public-cache.mjs --case document-404",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-007-2",
        "use_case_ref": "UC-READ-01",
        "ac_ref": "AC-2",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "local Cloudflare workerd plus real seeded origin",
        "cases": [
          {
            "start_ref": "seeded_public_reader",
            "action": {
              "actor": "cli_user",
              "steps": [
                "`pnpm seed:e2e --json`",
                "`bun packages/platform/src/index.ts`",
                "`pnpm --filter @holocron/web build:worker`",
                "`pnpm --filter @holocron/web dev:worker`",
                "`node packages/web/scripts/verify-public-cache.mjs --case document-404`"
              ]
            },
            "end_state": {
              "must_observe": [
                "`HTTP 404`",
                "`Cache-Control: public, max-age=60, s-maxage=60`",
                "`Cloudflare-CDN-Cache-Control: max-age=60`"
              ],
              "must_not_observe": [
                "`HTTP 200`",
                "`Cache-Control: no-store`",
                "`HTTP 502`",
                "`empty 404 body`",
                "`invalid token rendered as static placeholder`"
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "the not-found UI is returned with HTTP 200",
            "the 404 response loses the required cache policy",
            "a hardcoded or mocked 404 replaces the real invalid-token branch"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "topology": "single-node"
      }
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN an anonymous real public-reader request WHEN its response headers are inspected THEN the HTTP 200 response has no Set-Cookie or Vary header.",
      "verify": "node packages/web/scripts/verify-public-cache.mjs --case public-privacy",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-007-3",
        "use_case_ref": "UC-READ-01",
        "ac_ref": "AC-3",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "local Cloudflare workerd plus real seeded origin",
        "cases": [
          {
            "start_ref": "seeded_public_reader",
            "action": {
              "actor": "cli_user",
              "steps": [
                "`pnpm seed:e2e --json`",
                "`bun packages/platform/src/index.ts`",
                "`pnpm --filter @holocron/web build:worker`",
                "`pnpm --filter @holocron/web dev:worker`",
                "`node packages/web/scripts/verify-public-cache.mjs --case public-privacy`"
              ]
            },
            "end_state": {
              "must_observe": [
                "`HTTP 200`",
                "`set-cookie: absent`",
                "`vary: absent`"
              ],
              "must_not_observe": [
                "`Set-Cookie:`",
                "`Vary:`",
                "`HTTP 401`",
                "`public document body: empty`",
                "`static header fixture`"
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "a session read adds identity-specific response state",
            "the public response varies by request identity",
            "an empty or static public document passes without the seeded origin",
            "a mock header object replaces the real Worker response",
            "the check substitutes an in-memory header object"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "topology": "single-node"
      }
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the real origin is unavailable WHEN workerd serves the public route THEN it returns HTTP 502 with no-store and the positive matcher leaves `/d/**` outside protected-path handling.",
      "verify": "node packages/web/scripts/verify-public-cache.mjs --case origin-502-and-public-matcher",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-007-4",
        "use_case_ref": "UC-READ-01",
        "ac_ref": "AC-4",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "local Cloudflare workerd plus stopped real origin",
        "cases": [
          {
            "start_ref": "origin_unavailable",
            "action": {
              "actor": "cli_user",
              "steps": [
                "`pnpm --filter @holocron/web build:worker`",
                "`pnpm --filter @holocron/web dev:worker`",
                "`node packages/web/scripts/verify-public-cache.mjs --case origin-502-and-public-matcher`"
              ]
            },
            "end_state": {
              "must_observe": [
                "`HTTP 502`",
                "`Cache-Control: no-store`",
                "`public-path-matcher: excluded`"
              ],
              "must_not_observe": [
                "`Cloudflare-CDN-Cache-Control: max-age=60`",
                "`HTTP 200`",
                "`cached-error`",
                "`origin-error body: empty`",
                "`static matcher result`"
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "a transient origin failure enters the public cache",
            "a broad negative-lookahead matcher captures `/d/**`",
            "an empty or static route result passes without disconnecting the real origin",
            "a stubbed origin failure or mocked Cache API reports success",
            "the verifier fakes origin failure or cache observations"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "topology": "single-node"
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "primary": false,
      "description": "Real HTTP 200 document responses carry the exact public 60-second cache policy.",
      "verify": "node packages/web/scripts/verify-public-cache.mjs --case document-200",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "Real HTTP 404 document responses carry the exact public 60-second cache policy.",
      "verify": "node packages/web/scripts/verify-public-cache.mjs --case document-404",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "Real anonymous HTTP 200 document responses contain neither Set-Cookie nor Vary.",
      "verify": "node packages/web/scripts/verify-public-cache.mjs --case public-privacy",
      "maps_to_ac": "AC-3"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "primary": false,
      "description": "A real origin outage returns HTTP 502 no-store and excludes the public route from protected matching.",
      "verify": "node packages/web/scripts/verify-public-cache.mjs --case origin-502-and-public-matcher",
      "maps_to_ac": "AC-4"
    }
  ]
}
-->

</details>
