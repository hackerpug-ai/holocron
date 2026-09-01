# Task WEB-003: CF Access origin client + server-only credential boundary (`lib/env.server.ts`)
> Status: ✅ Completed
> Commit: fb9fd55479f3bd1761a48e6ad91cd3a532fa67b5
> Reviewer: betterauth-reviewer
> Completed: 2026-09-01T07:04:03Z

## What this does

All public-reader origin requests cross one server-only Access boundary, with credentials sent only as request headers and unavailable to browser bundles or public responses.

## Why

PRD references: .spec/prds/web-client/10-technical-requirements/04-api-design.md, .spec/prds/web-client/10-technical-requirements/06-external-dependencies.md, .spec/prds/web-client/10-technical-requirements/08-technical-risks.md#16, .spec/prds/web-client/10-technical-requirements/08-technical-risks.md#19, .spec/prds/web-client/10-technical-requirements/10-routing.md

## How to verify

`node packages/web/scripts/verify-origin-boundary.mjs --case access-forwarding`

## Scope

- packages/web/lib/env.server.ts
- packages/web/lib/public-reader/origin.ts
- packages/web/scripts/verify-origin-boundary.mjs

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 01](./SPRINT.md)
> Status: Backlog
> Assignee: `betterauth-implementer`
> Priority: Not specified
> Points: 3
> Wave: B
> Task type: FEATURE
> Proposed by: `betterauth-planner`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Runtime commands

- **Test:** `node packages/web/scripts/verify-origin-boundary.mjs --case access-forwarding`
- **Typecheck:** `pnpm --filter @holocron/web typecheck`
- **Lint:** `See Evidence Gates.`

## Outcome

All public-reader origin requests cross one server-only Access boundary, with credentials sent only as request headers and unavailable to browser bundles or public responses.

## Critical constraints

- Use `server-only` and server-side `cloudflare:workers` binding access; never use `NEXT_PUBLIC_` variables, browser environment access, `.env` literals, vars entries for secrets, or client imports.
- Use real CF Access header names `CF-Access-Client-Id` and `CF-Access-Client-Secret`, and never log or reflect values.
- No mocked fetch, token fixture, canned origin body, fake bundle scan, skipped service test, placeholder credentials, or deployment.

## Done when

- [ ] AC-1: GIVEN the seeded public document and real local credentials WHEN the Worker page fetches the origin THEN the origin receives the two CF Access request headers and the browser receives a complete HTTP 200 response with neither header reflected.
- [ ] AC-2: GIVEN a real built Worker WHEN its generated client assets are scanned after a successful public read THEN neither Access credential name nor value-bearing server binding code appears in browser-shipped output.
- [ ] AC-3: GIVEN the local Worker has no usable origin credential tuple WHEN the public route is requested THEN it fails as HTTP 502 with `Cache-Control: no-store` and does not expose missing-variable diagnostics or any secret material.
- [ ] AC-4: GIVEN the real platform origin is stopped after a successful live request WHEN the Worker public route is retried THEN it returns a controlled no-store HTTP 502 rather than stale content, a raw error, or a false success.
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Specification

**Objective:** PRD references: .spec/prds/web-client/10-technical-requirements/04-api-design.md, .spec/prds/web-client/10-technical-requirements/06-external-dependencies.md, .spec/prds/web-client/10-technical-requirements/08-technical-risks.md#16, .spec/prds/web-client/10-technical-requirements/08-technical-risks.md#19, .spec/prds/web-client/10-technical-requirements/10-routing.md

**Success state:** All public-reader origin requests cross one server-only Access boundary, with credentials sent only as request headers and unavailable to browser bundles or public responses.

## Acceptance criteria

### AC-1: GIVEN the seeded public document and real local credentials WHEN the Worker page fetches the origin THEN the origin receives the two CF Access request headers and the browser receives a complete HTTP 200 response with neither header reflected. [PRIMARY]

- **GIVEN:** the seeded public document and real local credentials
- **WHEN:** the Worker page fetches the origin
- **THEN:** the origin receives the two CF Access request headers and the browser receives a complete HTTP 200 response with neither header reflected.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** local Cloudflare workerd plus real platform origin
- **TDD_STATE:** `none`
- **VERIFY:** `node packages/web/scripts/verify-origin-boundary.mjs --case access-forwarding`

#### Scenario contract

```json
{
  "id": "SC-WEB-003-1",
  "use_case_ref": "UC-READ-01",
  "ac_ref": "AC-1",
  "primary": true,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "local Cloudflare workerd plus real platform origin",
  "cases": [
    {
      "start_ref": "seeded_public_document",
      "action": {
        "actor": "cli_user",
        "steps": [
          "`pnpm seed:e2e --json`",
          "`set -a; source .env; set +a; bun packages/platform/src/index.ts`",
          "`pnpm --filter @holocron/web build:worker`",
          "`pnpm --filter @holocron/web dev:worker`",
          "`node packages/web/scripts/verify-origin-boundary.mjs --case access-forwarding`"
        ]
      },
      "end_state": {
        "must_observe": [
          "`status: 200`",
          "`origin-access-id: received`",
          "`origin-access-secret: received`",
          "`response-access-headers: absent`"
        ],
        "must_not_observe": [
          "`CF-Access-Client-Id:`",
          "`CF-Access-Client-Secret:`",
          "`status: 502`",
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
      "the origin client omits an Access header",
      "the request credentials are copied into the browser response",
      "the origin is replaced with a mocked fetch implementation"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "topology": "single-node"
}
```

### AC-2: GIVEN a real built Worker WHEN its generated client assets are scanned after a successful public read THEN neither Access credential name nor value-bearing server binding code appears in browser-shipped output.

- **GIVEN:** a real built Worker
- **WHEN:** its generated client assets are scanned after a successful public read
- **THEN:** neither Access credential name nor value-bearing server binding code appears in browser-shipped output.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** vinext production artifact plus local Cloudflare workerd
- **TDD_STATE:** `none`
- **VERIFY:** `node packages/web/scripts/verify-origin-boundary.mjs --case client-bundle-purity`

#### Scenario contract

```json
{
  "id": "SC-WEB-003-2",
  "use_case_ref": "UC-READ-01",
  "ac_ref": "AC-2",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "vinext production artifact plus local Cloudflare workerd",
  "cases": [
    {
      "start_ref": "seeded_public_document",
      "action": {
        "actor": "cli_user",
        "steps": [
          "`set -a; source .env; set +a; pnpm --filter @holocron/web build:worker`",
          "`pnpm --filter @holocron/web dev:worker`",
          "`node packages/web/scripts/verify-origin-boundary.mjs --case client-bundle-purity`"
        ]
      },
      "end_state": {
        "must_observe": [
          "`public-read: 200`",
          "`client-binding-references: 0`"
        ],
        "must_not_observe": [
          "`CF_ACCESS_CLIENT_ID`",
          "`CF_ACCESS_CLIENT_SECRET`",
          "`cloudflare:workers`",
          "`worker: disconnected`",
          "`mock response`",
          "`stub response`",
          "`empty client artifact`",
          "`static-server`"
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "a server module crosses a client import boundary",
      "secret access uses a public build-time environment variable",
      "a disconnected Worker, mock/stubbed response, empty artifact, or static-server target is accepted",
      "the check scans source files rather than the emitted client artifact"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "topology": "single-node"
}
```

### AC-3: GIVEN the local Worker has no usable origin credential tuple WHEN the public route is requested THEN it fails as HTTP 502 with `Cache-Control: no-store` and does not expose missing-variable diagnostics or any secret material.

- **GIVEN:** the local Worker has no usable origin credential tuple
- **WHEN:** the public route is requested
- **THEN:** it fails as HTTP 502 with `Cache-Control: no-store` and does not expose missing-variable diagnostics or any secret material.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** local Cloudflare workerd
- **TDD_STATE:** `none`
- **VERIFY:** `node packages/web/scripts/verify-origin-boundary.mjs --case missing-credentials`

#### Scenario contract

```json
{
  "id": "SC-WEB-003-3",
  "use_case_ref": "UC-READ-01",
  "ac_ref": "AC-3",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "local Cloudflare workerd",
  "cases": [
    {
      "start_ref": "built_public_worker",
      "action": {
        "actor": "cli_user",
        "steps": [
          "`pnpm --filter @holocron/web build:worker`",
          "`pnpm --filter @holocron/web dev:worker`",
          "`node packages/web/scripts/verify-origin-boundary.mjs --case missing-credentials`"
        ]
      },
      "end_state": {
        "must_observe": [
          "`status: 502`",
          "`cache-control: no-store`",
          "`credential-diagnostics: absent`",
          "`credential-tuple: absent`"
        ],
        "must_not_observe": [
          "`CF_ACCESS_CLIENT`",
          "`status: 200`",
          "`cache-control: public, max-age=60, s-maxage=60`",
          "`worker: disconnected`",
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
      "the client silently falls back to an unauthenticated origin fetch",
      "an outage response is cached",
      "a disconnected Worker, mock/stubbed origin, empty response, or static-server 502 is accepted",
      "a thrown environment error leaks details to a stranger"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "topology": "single-node"
}
```

### AC-4: GIVEN the real platform origin is stopped after a successful live request WHEN the Worker public route is retried THEN it returns a controlled no-store HTTP 502 rather than stale content, a raw error, or a false success.

- **GIVEN:** the real platform origin is stopped after a successful live request
- **WHEN:** the Worker public route is retried
- **THEN:** it returns a controlled no-store HTTP 502 rather than stale content, a raw error, or a false success.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** local Cloudflare workerd plus stopped real platform origin
- **TDD_STATE:** `none`
- **VERIFY:** `node packages/web/scripts/verify-origin-boundary.mjs --case origin-unavailable`

#### Scenario contract

```json
{
  "id": "SC-WEB-003-4",
  "use_case_ref": "UC-READ-01",
  "ac_ref": "AC-4",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "local Cloudflare workerd plus stopped real platform origin",
  "cases": [
    {
      "start_ref": "origin_outage",
      "action": {
        "actor": "cli_user",
        "steps": [
          "`pnpm --filter @holocron/web build:worker`",
          "`pnpm --filter @holocron/web dev:worker`",
          "`node packages/web/scripts/verify-origin-boundary.mjs --case origin-unavailable`"
        ]
      },
      "end_state": {
        "must_observe": [
          "`status: 502`",
          "`cache-control: no-store`",
          "`temporarily unavailable`"
        ],
        "must_not_observe": [
          "`status: 200`",
          "`Cloudflare-CDN-Cache-Control: max-age=60`",
          "`stack trace`",
          "`worker: disconnected`",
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
      "origin connection errors become a fake document response",
      "transient failure enters public cache",
      "a replacement mock origin is used to simulate outage"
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
| TC-1 | AC-1 | Real origin sees Access headers while real browser response does not. | `node packages/web/scripts/verify-origin-boundary.mjs --case access-forwarding` |
| TC-2 | AC-2 | Built client artifacts contain no Access binding references. | `node packages/web/scripts/verify-origin-boundary.mjs --case client-bundle-purity` |
| TC-3 | AC-3 | Missing credentials are a no-store 502 without diagnostics. | `node packages/web/scripts/verify-origin-boundary.mjs --case missing-credentials` |
| TC-4 | AC-4 | A stopped real origin produces controlled no-store 502 behavior. | `node packages/web/scripts/verify-origin-boundary.mjs --case origin-unavailable` |

## Reading list

1. packages/docs-reader/src/reader.ts:75-117 [PRIMARY PATTERN]
2. packages/docs-reader/wrangler.jsonc
3. packages/web/package.json
4. packages/web/app/(public)/layout.tsx

## Guardrails

### WRITE-ALLOWED

- packages/web/lib/env.server.ts
- packages/web/lib/public-reader/origin.ts
- packages/web/scripts/verify-origin-boundary.mjs

### WRITE-PROHIBITED

- packages/docs-reader/**
- packages/platform/**
- packages/web/app/(public)/d/[token]/page.tsx
- packages/web/app/(public)/d/[token]/assets/[id]/route.ts
- packages/web/lib/share-token.ts
- packages/web/package.json
- pnpm-lock.yaml
- packages/web/wrangler.jsonc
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

- **Implementer:** `betterauth-implementer`
- **Planner provenance:** `betterauth-planner`
- **Rationale:** This assignment is the specialist proposal recorded for WEB-003.
- **Reviewer:** Use the matching project-local reviewer; use `security-reviewer` for security-boundary changes.

## Evidence gates

- **AC-1:** `node packages/web/scripts/verify-origin-boundary.mjs --case access-forwarding`
- **AC-2:** `node packages/web/scripts/verify-origin-boundary.mjs --case client-bundle-purity`
- **AC-3:** `node packages/web/scripts/verify-origin-boundary.mjs --case missing-credentials`
- **AC-4:** `node packages/web/scripts/verify-origin-boundary.mjs --case origin-unavailable`
- **Gate 2:** `pnpm --filter @holocron/web typecheck` — Command exits 0 and proves its named real-service path.
- **Gate 3:** `pnpm --filter @holocron/web build:worker` — Command exits 0 and proves its named real-service path.
- **Gate 4:** `node packages/web/scripts/verify-origin-boundary.mjs --case access-forwarding` — Command exits 0 and proves its named real-service path.
- **Gate 5:** `node packages/web/scripts/verify-origin-boundary.mjs --case client-bundle-purity` — Command exits 0 and proves its named real-service path.
- **Gate 6:** `node packages/web/scripts/verify-origin-boundary.mjs --case missing-credentials` — Command exits 0 and proves its named real-service path.
- **Gate 7:** `node packages/web/scripts/verify-origin-boundary.mjs --case origin-unavailable` — Command exits 0 and proves its named real-service path.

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
- WEB-002

### Blocks

- None.

## Notes

### PRD references

- .spec/prds/web-client/10-technical-requirements/04-api-design.md
- .spec/prds/web-client/10-technical-requirements/06-external-dependencies.md
- .spec/prds/web-client/10-technical-requirements/08-technical-risks.md#16
- .spec/prds/web-client/10-technical-requirements/08-technical-risks.md#19
- .spec/prds/web-client/10-technical-requirements/10-routing.md

### Capabilities

- **CAP-AUTH-05** (enables) — The privileged origin request is centralized after validation.
- **CAP-AUTH-02** (preserves) — The public response never exposes an Access credential, cookie, or identity-specific header.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "WEB-003",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "seeded_public_document": {
      "seed_method": "cli",
      "description": "`pnpm seed:e2e --json` reports non-empty seeded rows including `share-e2e-figures`; the real platform origin owns port 4111 and vinext workerd owns 8788 with operator-provided Access secrets from ignored configuration. Empty seed output, disconnected listeners, mock origins, stub responses, and static servers are invalid."
    },
    "built_public_worker": {
      "seed_method": "cli",
      "description": "For the missing-credential case, a real vinext artifact is started by wrangler on port 8788 with the origin credential tuple explicitly absent; the verifier first rejects any inherited Access tuple, disconnected process, empty listener, mock/stubbed origin, or static-server target."
    },
    "origin_outage": {
      "seed_method": "cli",
      "description": "The same non-empty real seeded stack first records a live 200, then the real platform-origin process is stopped while workerd remains reachable; no mock, stub, empty response, or replacement server is introduced."
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the seeded public document and real local credentials WHEN the Worker page fetches the origin THEN the origin receives the two CF Access request headers and the browser receives a complete HTTP 200 response with neither header reflected.",
      "verify": "node packages/web/scripts/verify-origin-boundary.mjs --case access-forwarding",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-003-1",
        "use_case_ref": "UC-READ-01",
        "ac_ref": "AC-1",
        "primary": true,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "local Cloudflare workerd plus real platform origin",
        "cases": [
          {
            "start_ref": "seeded_public_document",
            "action": {
              "actor": "cli_user",
              "steps": [
                "`pnpm seed:e2e --json`",
                "`set -a; source .env; set +a; bun packages/platform/src/index.ts`",
                "`pnpm --filter @holocron/web build:worker`",
                "`pnpm --filter @holocron/web dev:worker`",
                "`node packages/web/scripts/verify-origin-boundary.mjs --case access-forwarding`"
              ]
            },
            "end_state": {
              "must_observe": [
                "`status: 200`",
                "`origin-access-id: received`",
                "`origin-access-secret: received`",
                "`response-access-headers: absent`"
              ],
              "must_not_observe": [
                "`CF-Access-Client-Id:`",
                "`CF-Access-Client-Secret:`",
                "`status: 502`",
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
            "the origin client omits an Access header",
            "the request credentials are copied into the browser response",
            "the origin is replaced with a mocked fetch implementation"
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
      "description": "GIVEN a real built Worker WHEN its generated client assets are scanned after a successful public read THEN neither Access credential name nor value-bearing server binding code appears in browser-shipped output.",
      "verify": "node packages/web/scripts/verify-origin-boundary.mjs --case client-bundle-purity",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-003-2",
        "use_case_ref": "UC-READ-01",
        "ac_ref": "AC-2",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "vinext production artifact plus local Cloudflare workerd",
        "cases": [
          {
            "start_ref": "seeded_public_document",
            "action": {
              "actor": "cli_user",
              "steps": [
                "`set -a; source .env; set +a; pnpm --filter @holocron/web build:worker`",
                "`pnpm --filter @holocron/web dev:worker`",
                "`node packages/web/scripts/verify-origin-boundary.mjs --case client-bundle-purity`"
              ]
            },
            "end_state": {
              "must_observe": [
                "`public-read: 200`",
                "`client-binding-references: 0`"
              ],
              "must_not_observe": [
                "`CF_ACCESS_CLIENT_ID`",
                "`CF_ACCESS_CLIENT_SECRET`",
                "`cloudflare:workers`",
                "`worker: disconnected`",
                "`mock response`",
                "`stub response`",
                "`empty client artifact`",
                "`static-server`"
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "a server module crosses a client import boundary",
            "secret access uses a public build-time environment variable",
            "a disconnected Worker, mock/stubbed response, empty artifact, or static-server target is accepted",
            "the check scans source files rather than the emitted client artifact"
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
      "description": "GIVEN the local Worker has no usable origin credential tuple WHEN the public route is requested THEN it fails as HTTP 502 with `Cache-Control: no-store` and does not expose missing-variable diagnostics or any secret material.",
      "verify": "node packages/web/scripts/verify-origin-boundary.mjs --case missing-credentials",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-003-3",
        "use_case_ref": "UC-READ-01",
        "ac_ref": "AC-3",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "local Cloudflare workerd",
        "cases": [
          {
            "start_ref": "built_public_worker",
            "action": {
              "actor": "cli_user",
              "steps": [
                "`pnpm --filter @holocron/web build:worker`",
                "`pnpm --filter @holocron/web dev:worker`",
                "`node packages/web/scripts/verify-origin-boundary.mjs --case missing-credentials`"
              ]
            },
            "end_state": {
              "must_observe": [
                "`status: 502`",
                "`cache-control: no-store`",
                "`credential-diagnostics: absent`",
                "`credential-tuple: absent`"
              ],
              "must_not_observe": [
                "`CF_ACCESS_CLIENT`",
                "`status: 200`",
                "`cache-control: public, max-age=60, s-maxage=60`",
                "`worker: disconnected`",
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
            "the client silently falls back to an unauthenticated origin fetch",
            "an outage response is cached",
            "a disconnected Worker, mock/stubbed origin, empty response, or static-server 502 is accepted",
            "a thrown environment error leaks details to a stranger"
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
      "description": "GIVEN the real platform origin is stopped after a successful live request WHEN the Worker public route is retried THEN it returns a controlled no-store HTTP 502 rather than stale content, a raw error, or a false success.",
      "verify": "node packages/web/scripts/verify-origin-boundary.mjs --case origin-unavailable",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-003-4",
        "use_case_ref": "UC-READ-01",
        "ac_ref": "AC-4",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "local Cloudflare workerd plus stopped real platform origin",
        "cases": [
          {
            "start_ref": "origin_outage",
            "action": {
              "actor": "cli_user",
              "steps": [
                "`pnpm --filter @holocron/web build:worker`",
                "`pnpm --filter @holocron/web dev:worker`",
                "`node packages/web/scripts/verify-origin-boundary.mjs --case origin-unavailable`"
              ]
            },
            "end_state": {
              "must_observe": [
                "`status: 502`",
                "`cache-control: no-store`",
                "`temporarily unavailable`"
              ],
              "must_not_observe": [
                "`status: 200`",
                "`Cloudflare-CDN-Cache-Control: max-age=60`",
                "`stack trace`",
                "`worker: disconnected`",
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
            "origin connection errors become a fake document response",
            "transient failure enters public cache",
            "a replacement mock origin is used to simulate outage"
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
      "description": "Real origin sees Access headers while real browser response does not.",
      "verify": "node packages/web/scripts/verify-origin-boundary.mjs --case access-forwarding",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "Built client artifacts contain no Access binding references.",
      "verify": "node packages/web/scripts/verify-origin-boundary.mjs --case client-bundle-purity",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "Missing credentials are a no-store 502 without diagnostics.",
      "verify": "node packages/web/scripts/verify-origin-boundary.mjs --case missing-credentials",
      "maps_to_ac": "AC-3"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "primary": false,
      "description": "A stopped real origin produces controlled no-store 502 behavior.",
      "verify": "node packages/web/scripts/verify-origin-boundary.mjs --case origin-unavailable",
      "maps_to_ac": "AC-4"
    }
  ]
}
-->

</details>
