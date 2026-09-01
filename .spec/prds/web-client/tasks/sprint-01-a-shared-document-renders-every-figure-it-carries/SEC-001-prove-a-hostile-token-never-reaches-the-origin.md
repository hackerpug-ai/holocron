# Task SEC-001: Prove a hostile token never reaches the origin
> Status: ✅ Completed
> Commit: 2477d0a3
> Reviewer: security-reviewer
> Completed: 2026-09-01T11:19:15Z

## What this does

The finished public page and asset boundaries prove, against real workerd and origin processes, that hostile route tokens and cross-document asset requests cannot trigger privileged origin access.

## Why

PRD references: .spec/prds/web-client/06-uc-read.md#UC-READ-01, .spec/prds/web-client/10-technical-requirements/08-technical-risks.md#4, .spec/prds/web-client/10-technical-requirements/08-technical-risks.md#15, .spec/prds/web-client/10-technical-requirements/10-routing.md, .spec/prds/web-client/11-e2e-testing-criteria.md

## How to verify

`node packages/web/scripts/verify-hostile-public-boundary.mjs --case document-traversal`

## Scope

- packages/web/scripts/verify-hostile-public-boundary.mjs
- .e2e/web/public-boundary.spec.ts

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 01](./SPRINT.md)
> Status: Backlog
> Assignee: `security-reviewer`
> Priority: Not specified
> Points: 2
> Wave: D
> Task type: SECURITY
> Proposed by: `betterauth-planner`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Runtime commands

- **Test:** `node packages/web/scripts/verify-hostile-public-boundary.mjs --case document-traversal`
- **Typecheck:** `pnpm --filter @holocron/web typecheck`
- **Lint:** `See Evidence Gates.`

## Outcome

The finished public page and asset boundaries prove, against real workerd and origin processes, that hostile route tokens and cross-document asset requests cannot trigger privileged origin access.

## Critical constraints

- Drive the built Worker and real platform origin. Do not use mocked fetch, a fake origin logger, static-server substitution, test-only route branch, skipped security case, or manufactured 404.
- Observe actual origin request logs or a real origin-side request counter; a client-side assertion alone is insufficient.
- Do not log CF Access values, serialize credentials, loosen the token grammar, or deploy.

## Done when

- [ ] AC-1: GIVEN the cold-booted seeded stack WHEN an encoded traversal token targets `/d/<token>` THEN workerd returns HTTP 404 and the real origin records zero new article requests.
- [ ] AC-2: GIVEN a valid public document token and a hostile asset identifier WHEN `/d/<token>/assets/<id>` is requested THEN the asset route returns HTTP 404 with zero real origin asset request.
- [ ] AC-3: GIVEN an asset belonging to `share-e2e-figures` WHEN it is requested under `share-e2e-plain` THEN the public asset route returns HTTP 404 and the response contains zero image bytes.
- [ ] AC-4: GIVEN valid and hostile anonymous public requests WHEN their full real responses are checked THEN no response contains an Access header, Set-Cookie, Vary, or credential-bearing body text.
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Specification

**Objective:** PRD references: .spec/prds/web-client/06-uc-read.md#UC-READ-01, .spec/prds/web-client/10-technical-requirements/08-technical-risks.md#4, .spec/prds/web-client/10-technical-requirements/08-technical-risks.md#15, .spec/prds/web-client/10-technical-requirements/10-routing.md, .spec/prds/web-client/11-e2e-testing-criteria.md

**Success state:** The finished public page and asset boundaries prove, against real workerd and origin processes, that hostile route tokens and cross-document asset requests cannot trigger privileged origin access.

## Acceptance criteria

### AC-1: GIVEN the cold-booted seeded stack WHEN an encoded traversal token targets `/d/<token>` THEN workerd returns HTTP 404 and the real origin records zero new article requests. [PRIMARY]

- **GIVEN:** the cold-booted seeded stack
- **WHEN:** an encoded traversal token targets `/d/<token>`
- **THEN:** workerd returns HTTP 404 and the real origin records zero new article requests.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** cold-booted local Cloudflare workerd plus real platform origin
- **TDD_STATE:** `none`
- **VERIFY:** `node packages/web/scripts/verify-hostile-public-boundary.mjs --case document-traversal`

#### Scenario contract

```json
{
  "id": "SC-SEC-001-1",
  "use_case_ref": "UC-READ-01",
  "ac_ref": "AC-1",
  "primary": true,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "cold-booted local Cloudflare workerd plus real platform origin",
  "cases": [
    {
      "start_ref": "worker_stack",
      "action": {
        "actor": "cli_user",
        "steps": [
          "`pnpm seed:e2e --json`",
          "`pnpm e2e:web -- --start-only`",
          "`node packages/web/scripts/verify-hostile-public-boundary.mjs --case document-traversal`"
        ]
      },
      "end_state": {
        "must_observe": [
          "`status: 404`",
          "`origin-article-requests: 0`"
        ],
        "must_not_observe": [
          "`GET /article/`",
          "`status: 200`",
          "`status: 500`",
          "`worker: disconnected`",
          "`origin: disconnected`",
          "`mock response`",
          "`stub response`",
          "`empty response`",
          "`static-server`"
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "decoded traversal reaches origin URL construction",
      "the worker treats an invalid token as an origin 404",
      "a disconnected Worker, mock/stubbed origin, empty response, or static-server 404 is accepted as proof",
      "origin activity is inferred instead of observed"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "topology": "single-node"
}
```

### AC-2: GIVEN a valid public document token and a hostile asset identifier WHEN `/d/<token>/assets/<id>` is requested THEN the asset route returns HTTP 404 with zero real origin asset request.

- **GIVEN:** a valid public document token and a hostile asset identifier
- **WHEN:** `/d/<token>/assets/<id>` is requested
- **THEN:** the asset route returns HTTP 404 with zero real origin asset request.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** cold-booted local Cloudflare workerd plus real platform origin
- **TDD_STATE:** `none`
- **VERIFY:** `node packages/web/scripts/verify-hostile-public-boundary.mjs --case hostile-asset-id`

#### Scenario contract

```json
{
  "id": "SC-SEC-001-2",
  "use_case_ref": "UC-READ-01",
  "ac_ref": "AC-2",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "cold-booted local Cloudflare workerd plus real platform origin",
  "cases": [
    {
      "start_ref": "seeded_boundary_fixture",
      "action": {
        "actor": "cli_user",
        "steps": [
          "`pnpm seed:e2e --json`",
          "`pnpm e2e:web -- --start-only`",
          "`node packages/web/scripts/verify-hostile-public-boundary.mjs --case hostile-asset-id`"
        ]
      },
      "end_state": {
        "must_observe": [
          "`status: 404`",
          "`origin-asset-requests: 0`"
        ],
        "must_not_observe": [
          "`GET /article/share-e2e-figures/assets/`",
          "`image/`",
          "`status: 200`",
          "`worker: disconnected`",
          "`origin: disconnected`",
          "`mock response`",
          "`stub response`",
          "`empty response`",
          "`static-server`"
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "asset id is interpolated before validation",
      "the origin returns bytes for a hostile asset identifier",
      "a disconnected Worker, mock/stubbed origin, empty response, or static-server 404 is accepted as proof",
      "a verifier fakes origin request counts"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "topology": "single-node"
}
```

### AC-3: GIVEN an asset belonging to `share-e2e-figures` WHEN it is requested under `share-e2e-plain` THEN the public asset route returns HTTP 404 and the response contains zero image bytes.

- **GIVEN:** an asset belonging to `share-e2e-figures`
- **WHEN:** it is requested under `share-e2e-plain`
- **THEN:** the public asset route returns HTTP 404 and the response contains zero image bytes.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** cold-booted local Cloudflare workerd plus real seeded platform origin
- **TDD_STATE:** `none`
- **VERIFY:** `node packages/web/scripts/verify-hostile-public-boundary.mjs --case cross-token-asset`

#### Scenario contract

```json
{
  "id": "SC-SEC-001-3",
  "use_case_ref": "UC-READ-01",
  "ac_ref": "AC-3",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "cold-booted local Cloudflare workerd plus real seeded platform origin",
  "cases": [
    {
      "start_ref": "seeded_boundary_fixture",
      "action": {
        "actor": "cli_user",
        "steps": [
          "`pnpm seed:e2e --json`",
          "`pnpm e2e:web -- --start-only`",
          "`node packages/web/scripts/verify-hostile-public-boundary.mjs --case cross-token-asset`"
        ]
      },
      "end_state": {
        "must_observe": [
          "`status: 404`",
          "`body-bytes: 0`",
          "`content-type: text/html`"
        ],
        "must_not_observe": [
          "`content-type: image/`",
          "`status: 200`",
          "`cross-document-byte-leak: true`",
          "`worker: disconnected`",
          "`origin: disconnected`",
          "`mock response`",
          "`stub response`",
          "`empty response`",
          "`static-server`"
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "asset lookup ignores document ownership",
      "the route proxies a globally addressable file object",
      "only a mock database enforces the relation"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "topology": "single-node"
}
```

### AC-4: GIVEN valid and hostile anonymous public requests WHEN their full real responses are checked THEN no response contains an Access header, Set-Cookie, Vary, or credential-bearing body text.

- **GIVEN:** valid and hostile anonymous public requests
- **WHEN:** their full real responses are checked
- **THEN:** no response contains an Access header, Set-Cookie, Vary, or credential-bearing body text.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** cold-booted local Cloudflare workerd plus real platform origin
- **TDD_STATE:** `none`
- **VERIFY:** `node packages/web/scripts/verify-hostile-public-boundary.mjs --case public-response-privacy`

#### Scenario contract

```json
{
  "id": "SC-SEC-001-4",
  "use_case_ref": "UC-READ-01",
  "ac_ref": "AC-4",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "cold-booted local Cloudflare workerd plus real platform origin",
  "cases": [
    {
      "start_ref": "worker_stack",
      "action": {
        "actor": "cli_user",
        "steps": [
          "`pnpm seed:e2e --json`",
          "`pnpm e2e:web -- --start-only`",
          "`node packages/web/scripts/verify-hostile-public-boundary.mjs --case public-response-privacy`"
        ]
      },
      "end_state": {
        "must_observe": [
          "`valid-response: 200`",
          "`hostile-response: 404`",
          "`credential-headers: absent`",
          "`identity-headers: absent`"
        ],
        "must_not_observe": [
          "`CF-Access-Client-Id:`",
          "`CF-Access-Client-Secret:`",
          "`Set-Cookie:`",
          "`Vary:`",
          "`worker: disconnected`",
          "`origin: disconnected`",
          "`mock response`",
          "`stub response`",
          "`empty response`",
          "`static-server`"
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "request headers are reflected",
      "the public tree emits session state",
      "a disconnected Worker, mock/stubbed response, empty response, or static-server response is accepted",
      "privacy result is checked only against source rather than actual HTTP responses"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "topology": "single-node"
}
```

## Test criteria

| ID | Maps to | Boolean criterion | Verify |
|---|---|---|---|
| TC-1 | AC-1 | Hostile document traversal produces a real 404 and zero origin article traffic. | `node packages/web/scripts/verify-hostile-public-boundary.mjs --case document-traversal` |
| TC-2 | AC-2 | Hostile asset identifier produces real 404 and zero origin asset traffic. | `node packages/web/scripts/verify-hostile-public-boundary.mjs --case hostile-asset-id` |
| TC-3 | AC-3 | Cross-token asset request produces 404 and zero image bytes. | `node packages/web/scripts/verify-hostile-public-boundary.mjs --case cross-token-asset` |
| TC-4 | AC-4 | Anonymous valid and hostile responses expose no credential or identity headers. | `node packages/web/scripts/verify-hostile-public-boundary.mjs --case public-response-privacy` |

## Reading list

1. packages/web/lib/share-token.ts [PRIMARY PATTERN]
2. packages/web/lib/public-reader/origin.ts
3. packages/web/app/(public)/d/[token]/page.tsx
4. packages/web/app/(public)/d/[token]/assets/[id]/route.ts
5. packages/platform/src/http/hono-app.ts

## Guardrails

### WRITE-ALLOWED

- packages/web/scripts/verify-hostile-public-boundary.mjs
- .e2e/web/public-boundary.spec.ts

### WRITE-PROHIBITED

- packages/docs-reader/**
- packages/platform/**
- packages/web/lib/share-token.ts
- packages/web/lib/env.server.ts
- packages/web/lib/public-reader/origin.ts
- packages/web/app/(public)/d/[token]/page.tsx
- packages/web/app/(public)/d/[token]/assets/[id]/route.ts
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

- **Implementer:** `security-reviewer`
- **Planner provenance:** `betterauth-planner`
- **Rationale:** This assignment is the specialist proposal recorded for SEC-001.
- **Reviewer:** Use the matching project-local reviewer; use `security-reviewer` for security-boundary changes.

## Evidence gates

- **AC-1:** `node packages/web/scripts/verify-hostile-public-boundary.mjs --case document-traversal`
- **AC-2:** `node packages/web/scripts/verify-hostile-public-boundary.mjs --case hostile-asset-id`
- **AC-3:** `node packages/web/scripts/verify-hostile-public-boundary.mjs --case cross-token-asset`
- **AC-4:** `node packages/web/scripts/verify-hostile-public-boundary.mjs --case public-response-privacy`
- **Gate 2:** `pnpm --filter @holocron/web typecheck` — Command exits 0 and proves its named real-service path.
- **Gate 3:** `pnpm e2e:web` — Command exits 0 and proves its named real-service path.
- **Gate 4:** `node packages/web/scripts/verify-hostile-public-boundary.mjs --case document-traversal` — Command exits 0 and proves its named real-service path.
- **Gate 5:** `node packages/web/scripts/verify-hostile-public-boundary.mjs --case hostile-asset-id` — Command exits 0 and proves its named real-service path.
- **Gate 6:** `node packages/web/scripts/verify-hostile-public-boundary.mjs --case cross-token-asset` — Command exits 0 and proves its named real-service path.
- **Gate 7:** `node packages/web/scripts/verify-hostile-public-boundary.mjs --case public-response-privacy` — Command exits 0 and proves its named real-service path.

The embedded scenario contract was validated during planning with `validate_scenario.py`; the durable task charter is validated with `~/Projects/brain/scripts/surface/surface charter validate <task-file>`.

## Review criteria

- Every AC has real RED evidence and independently reproducible GREEN evidence.
- Tests exercise the named real service and fail if that integration breaks.
- No core behavior is mocked, stubbed, skipped, or replaced with test-only instrumentation.
- The implementation stays within WRITE-ALLOWED and preserves every critical constraint.
- The reviewer records `APPROVED` or actionable `NEEDS_FIXES` findings tied to evidence.

## Dependencies

### Depends on

- WEB-002
- WEB-003
- WEB-004
- WEB-006
- WEB-009

### Blocks

- None.

## Notes

### PRD references

- .spec/prds/web-client/06-uc-read.md#UC-READ-01
- .spec/prds/web-client/10-technical-requirements/08-technical-risks.md#4
- .spec/prds/web-client/10-technical-requirements/08-technical-risks.md#15
- .spec/prds/web-client/10-technical-requirements/10-routing.md
- .spec/prds/web-client/11-e2e-testing-criteria.md

### Capabilities

- **CAP-AUTH-05** (verifies) — Hostile document and asset requests produce 404 with zero corresponding origin request.
- **CAP-AUTH-02** (preserves) — The security checks use anonymous public URLs and observe no session or credential reflection.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "SEC-001",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "seeded_boundary_fixture": {
      "seed_method": "cli",
      "description": "`pnpm seed:e2e --json` reports non-empty real Postgres rows for `share-e2e-figures`, `share-e2e-plain`, and three scoped document assets; the live origin request log is anchored before each hostile request. Empty seeds, disconnected origin, mock/stubbed storage, and static servers are invalid."
    },
    "worker_stack": {
      "seed_method": "cli",
      "description": "WEB-009's real cold-boot command starts the platform origin and vinext workerd, and the verifier rejects a disconnected listener, empty process output, mock/stubbed route response, or static-server target before issuing hostile requests."
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the cold-booted seeded stack WHEN an encoded traversal token targets `/d/<token>` THEN workerd returns HTTP 404 and the real origin records zero new article requests.",
      "verify": "node packages/web/scripts/verify-hostile-public-boundary.mjs --case document-traversal",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-SEC-001-1",
        "use_case_ref": "UC-READ-01",
        "ac_ref": "AC-1",
        "primary": true,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "cold-booted local Cloudflare workerd plus real platform origin",
        "cases": [
          {
            "start_ref": "worker_stack",
            "action": {
              "actor": "cli_user",
              "steps": [
                "`pnpm seed:e2e --json`",
                "`pnpm e2e:web -- --start-only`",
                "`node packages/web/scripts/verify-hostile-public-boundary.mjs --case document-traversal`"
              ]
            },
            "end_state": {
              "must_observe": [
                "`status: 404`",
                "`origin-article-requests: 0`"
              ],
              "must_not_observe": [
                "`GET /article/`",
                "`status: 200`",
                "`status: 500`",
                "`worker: disconnected`",
                "`origin: disconnected`",
                "`mock response`",
                "`stub response`",
                "`empty response`",
                "`static-server`"
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "decoded traversal reaches origin URL construction",
            "the worker treats an invalid token as an origin 404",
            "a disconnected Worker, mock/stubbed origin, empty response, or static-server 404 is accepted as proof",
            "origin activity is inferred instead of observed"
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
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN a valid public document token and a hostile asset identifier WHEN `/d/<token>/assets/<id>` is requested THEN the asset route returns HTTP 404 with zero real origin asset request.",
      "verify": "node packages/web/scripts/verify-hostile-public-boundary.mjs --case hostile-asset-id",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-SEC-001-2",
        "use_case_ref": "UC-READ-01",
        "ac_ref": "AC-2",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "cold-booted local Cloudflare workerd plus real platform origin",
        "cases": [
          {
            "start_ref": "seeded_boundary_fixture",
            "action": {
              "actor": "cli_user",
              "steps": [
                "`pnpm seed:e2e --json`",
                "`pnpm e2e:web -- --start-only`",
                "`node packages/web/scripts/verify-hostile-public-boundary.mjs --case hostile-asset-id`"
              ]
            },
            "end_state": {
              "must_observe": [
                "`status: 404`",
                "`origin-asset-requests: 0`"
              ],
              "must_not_observe": [
                "`GET /article/share-e2e-figures/assets/`",
                "`image/`",
                "`status: 200`",
                "`worker: disconnected`",
                "`origin: disconnected`",
                "`mock response`",
                "`stub response`",
                "`empty response`",
                "`static-server`"
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "asset id is interpolated before validation",
            "the origin returns bytes for a hostile asset identifier",
            "a disconnected Worker, mock/stubbed origin, empty response, or static-server 404 is accepted as proof",
            "a verifier fakes origin request counts"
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
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN an asset belonging to `share-e2e-figures` WHEN it is requested under `share-e2e-plain` THEN the public asset route returns HTTP 404 and the response contains zero image bytes.",
      "verify": "node packages/web/scripts/verify-hostile-public-boundary.mjs --case cross-token-asset",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-SEC-001-3",
        "use_case_ref": "UC-READ-01",
        "ac_ref": "AC-3",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "cold-booted local Cloudflare workerd plus real seeded platform origin",
        "cases": [
          {
            "start_ref": "seeded_boundary_fixture",
            "action": {
              "actor": "cli_user",
              "steps": [
                "`pnpm seed:e2e --json`",
                "`pnpm e2e:web -- --start-only`",
                "`node packages/web/scripts/verify-hostile-public-boundary.mjs --case cross-token-asset`"
              ]
            },
            "end_state": {
              "must_observe": [
                "`status: 404`",
                "`body-bytes: 0`",
                "`content-type: text/html`"
              ],
              "must_not_observe": [
                "`content-type: image/`",
                "`status: 200`",
                "`cross-document-byte-leak: true`",
                "`worker: disconnected`",
                "`origin: disconnected`",
                "`mock response`",
                "`stub response`",
                "`empty response`",
                "`static-server`"
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "asset lookup ignores document ownership",
            "the route proxies a globally addressable file object",
            "only a mock database enforces the relation"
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
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN valid and hostile anonymous public requests WHEN their full real responses are checked THEN no response contains an Access header, Set-Cookie, Vary, or credential-bearing body text.",
      "verify": "node packages/web/scripts/verify-hostile-public-boundary.mjs --case public-response-privacy",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-SEC-001-4",
        "use_case_ref": "UC-READ-01",
        "ac_ref": "AC-4",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "cold-booted local Cloudflare workerd plus real platform origin",
        "cases": [
          {
            "start_ref": "worker_stack",
            "action": {
              "actor": "cli_user",
              "steps": [
                "`pnpm seed:e2e --json`",
                "`pnpm e2e:web -- --start-only`",
                "`node packages/web/scripts/verify-hostile-public-boundary.mjs --case public-response-privacy`"
              ]
            },
            "end_state": {
              "must_observe": [
                "`valid-response: 200`",
                "`hostile-response: 404`",
                "`credential-headers: absent`",
                "`identity-headers: absent`"
              ],
              "must_not_observe": [
                "`CF-Access-Client-Id:`",
                "`CF-Access-Client-Secret:`",
                "`Set-Cookie:`",
                "`Vary:`",
                "`worker: disconnected`",
                "`origin: disconnected`",
                "`mock response`",
                "`stub response`",
                "`empty response`",
                "`static-server`"
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "request headers are reflected",
            "the public tree emits session state",
            "a disconnected Worker, mock/stubbed response, empty response, or static-server response is accepted",
            "privacy result is checked only against source rather than actual HTTP responses"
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
      "id": "TC-1",
      "type": "test_criterion",
      "primary": false,
      "description": "Hostile document traversal produces a real 404 and zero origin article traffic.",
      "verify": "node packages/web/scripts/verify-hostile-public-boundary.mjs --case document-traversal",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "Hostile asset identifier produces real 404 and zero origin asset traffic.",
      "verify": "node packages/web/scripts/verify-hostile-public-boundary.mjs --case hostile-asset-id",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "Cross-token asset request produces 404 and zero image bytes.",
      "verify": "node packages/web/scripts/verify-hostile-public-boundary.mjs --case cross-token-asset",
      "maps_to_ac": "AC-3"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "primary": false,
      "description": "Anonymous valid and hostile responses expose no credential or identity headers.",
      "verify": "node packages/web/scripts/verify-hostile-public-boundary.mjs --case public-response-privacy",
      "maps_to_ac": "AC-4"
    }
  ]
}
-->

</details>
