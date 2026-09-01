# Task WEB-001: `vinext check` + wrangler config; `packages/web` builds and serves as a real Worker
> Status: ✅ Completed
> Commit: 71d873a9a8687542e73e2f3b770537c5baebe5c6
> Reviewer: cloudflare-workers-reviewer
> Completed: 2026-09-01T06:00:41Z

## What this does

A vinext-built Cloudflare Worker serves the public-reader URL through `wrangler dev --local` on port 8788.

## Why

PRD references: .spec/prds/web-client/10-technical-requirements/10-routing.md, .spec/prds/web-client/10-technical-requirements/08-technical-risks.md, .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/SPRINT.md

## How to verify

`pnpm --dir packages/web exec vinext check && pnpm --filter @holocron/web build:worker && node packages/web/scripts/verify-worker-runtime.mjs --case public-200`

## Scope

- packages/web/package.json
- pnpm-lock.yaml
- packages/web/vite.config.ts
- packages/web/wrangler.jsonc
- packages/web/scripts/verify-worker-runtime.mjs

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 01](./SPRINT.md)
> Status: Backlog
> Assignee: `cloudflare-workers-implementer`
> Priority: Not specified
> Points: 5
> Wave: A
> Task type: FEATURE
> Proposed by: `cloudflare-workers-planner`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Runtime commands

- **Test:** `pnpm --dir packages/web exec vinext check && pnpm --filter @holocron/web build:worker && node packages/web/scripts/verify-worker-runtime.mjs --case public-200`
- **Typecheck:** `pnpm --filter @holocron/web typecheck`
- **Lint:** `See Evidence Gates.`

## Outcome

A vinext-built Cloudflare Worker serves the public-reader URL through `wrangler dev --local` on port 8788.

## Critical constraints

- Use vinext and `wrangler dev --local`; `next dev`, static files, mocked fetch, in-memory Workers, and canned HTTP responses do not count.
- Do not add a second web package, placeholder Worker entrypoint, skipped check, fake runtime header, or deployment.
- Keep public-reader data wiring, asset routing, credentials, and cache policy out of this task.

## Done when

- [ ] AC-1: GIVEN installed workspace dependencies WHEN vinext compatibility and the Worker build run THEN workerd returns HTTP 200 for the public-reader route.
- [ ] AC-2: GIVEN the Worker build command WHEN local workerd starts THEN the runtime verifier observes a real HTML document response from port 8788.
- [ ] AC-3: GIVEN local workerd is running WHEN a nonexistent static resource is requested THEN it returns HTTP 404 instead of a process failure.
- [ ] AC-4: GIVEN the Worker integration WHEN package typecheck and the real runtime verifier run THEN both exit successfully without invoking the Next development server.
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Specification

**Objective:** PRD references: .spec/prds/web-client/10-technical-requirements/10-routing.md, .spec/prds/web-client/10-technical-requirements/08-technical-risks.md, .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/SPRINT.md

**Success state:** A vinext-built Cloudflare Worker serves the public-reader URL through `wrangler dev --local` on port 8788.

## Acceptance criteria

### AC-1: GIVEN installed workspace dependencies WHEN vinext compatibility and the Worker build run THEN workerd returns HTTP 200 for the public-reader route. [PRIMARY]

- **GIVEN:** installed workspace dependencies
- **WHEN:** vinext compatibility and the Worker build run
- **THEN:** workerd returns HTTP 200 for the public-reader route.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** local Cloudflare workerd via wrangler
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm --dir packages/web exec vinext check && pnpm --filter @holocron/web build:worker && node packages/web/scripts/verify-worker-runtime.mjs --case public-200`

#### Scenario contract

```json
{
  "id": "SC-WEB-001-1",
  "use_case_ref": "UC-READ-01",
  "ac_ref": "AC-1",
  "primary": true,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "local Cloudflare workerd via wrangler",
  "cases": [
    {
      "start_ref": "local_worker",
      "action": {
        "actor": "cli_user",
        "steps": [
          "`pnpm --dir packages/web exec vinext check`",
          "`pnpm --filter @holocron/web build:worker`",
          "`pnpm --filter @holocron/web dev:worker`",
          "`node packages/web/scripts/verify-worker-runtime.mjs --case public-200`"
        ]
      },
      "end_state": {
        "must_observe": [
          "`vinext check: 0`",
          "`HTTP 200`",
          "`http://127.0.0.1:8788/d/share-e2e-figures`"
        ],
        "must_not_observe": [
          "`next dev`",
          "`HTTP 000`",
          "`ECONNREFUSED`",
          "`static response body`",
          "`empty Worker artifact`"
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "vinext cannot build this Next application",
      "wrangler cannot load the built Worker artifact",
      "the verifier substitutes a static server, mock, or canned response"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "topology": "single-node"
}
```

### AC-2: GIVEN the Worker build command WHEN local workerd starts THEN the runtime verifier observes a real HTML document response from port 8788.

- **GIVEN:** the Worker build command
- **WHEN:** local workerd starts
- **THEN:** the runtime verifier observes a real HTML document response from port 8788.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** local Cloudflare workerd via wrangler
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm --filter @holocron/web build:worker && node packages/web/scripts/verify-worker-runtime.mjs --case html-response`

#### Scenario contract

```json
{
  "id": "SC-WEB-001-2",
  "use_case_ref": "UC-READ-01",
  "ac_ref": "AC-2",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "local Cloudflare workerd via wrangler",
  "cases": [
    {
      "start_ref": "local_worker",
      "action": {
        "actor": "cli_user",
        "steps": [
          "`pnpm --filter @holocron/web build:worker`",
          "`pnpm --filter @holocron/web dev:worker`",
          "`node packages/web/scripts/verify-worker-runtime.mjs --case html-response`"
        ]
      },
      "end_state": {
        "must_observe": [
          "`status: 200`",
          "`content-type: text/html`",
          "`worker: wrangler-local`"
        ],
        "must_not_observe": [
          "`status: 500`",
          "`content-type: application/octet-stream`",
          "`static-server`",
          "`body: empty`",
          "`mocked fetch`"
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "the process is not a real local Worker",
      "the Worker output is not routable",
      "the verifier uses mocked fetch"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "topology": "single-node"
}
```

### AC-3: GIVEN local workerd is running WHEN a nonexistent static resource is requested THEN it returns HTTP 404 instead of a process failure.

- **GIVEN:** local workerd is running
- **WHEN:** a nonexistent static resource is requested
- **THEN:** it returns HTTP 404 instead of a process failure.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** local Cloudflare workerd via wrangler
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm --filter @holocron/web build:worker && node packages/web/scripts/verify-worker-runtime.mjs --case missing-static-404`

#### Scenario contract

```json
{
  "id": "SC-WEB-001-3",
  "use_case_ref": "UC-READ-01",
  "ac_ref": "AC-3",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "local Cloudflare workerd via wrangler",
  "cases": [
    {
      "start_ref": "local_worker",
      "action": {
        "actor": "cli_user",
        "steps": [
          "`pnpm --filter @holocron/web build:worker`",
          "`pnpm --filter @holocron/web dev:worker`",
          "`node packages/web/scripts/verify-worker-runtime.mjs --case missing-static-404`"
        ]
      },
      "end_state": {
        "must_observe": [
          "`GET /_next/not-a-real-asset.js`",
          "`status: 404`"
        ],
        "must_not_observe": [
          "`status: 200`",
          "`status: 500`",
          "`ECONNREFUSED`",
          "`static fallback body`",
          "`empty route manifest`"
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "the generated Worker lacks route handling",
      "a static fallback replaces workerd",
      "the check fabricates a 404 response"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "topology": "single-node"
}
```

### AC-4: GIVEN the Worker integration WHEN package typecheck and the real runtime verifier run THEN both exit successfully without invoking the Next development server.

- **GIVEN:** the Worker integration
- **WHEN:** package typecheck and the real runtime verifier run
- **THEN:** both exit successfully without invoking the Next development server.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** local Cloudflare workerd via wrangler
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm --filter @holocron/web typecheck && pnpm --filter @holocron/web build:worker && node packages/web/scripts/verify-worker-runtime.mjs --case public-200`

#### Scenario contract

```json
{
  "id": "SC-WEB-001-4",
  "use_case_ref": "UC-READ-01",
  "ac_ref": "AC-4",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "local Cloudflare workerd via wrangler",
  "cases": [
    {
      "start_ref": "local_worker",
      "action": {
        "actor": "cli_user",
        "steps": [
          "`pnpm --filter @holocron/web typecheck`",
          "`pnpm --filter @holocron/web build:worker`",
          "`pnpm --filter @holocron/web dev:worker`",
          "`node packages/web/scripts/verify-worker-runtime.mjs --case public-200`"
        ]
      },
      "end_state": {
        "must_observe": [
          "`typecheck: 0`",
          "`status: 200`"
        ],
        "must_not_observe": [
          "`TypeScript error`",
          "`next dev`",
          "`HTTP 000`",
          "`static response body`",
          "`empty Worker artifact`"
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "the build scripts alias Next development mode",
      "workerd cannot execute the artifact",
      "the Worker entrypoint is an empty or static stub",
      "a mocked fetch returns HTTP 200 while workerd is disconnected",
      "the real HTTP assertion is skipped"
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
| TC-1 | AC-1 | vinext-built workerd returns HTTP 200 for the public-reader route. | `node packages/web/scripts/verify-worker-runtime.mjs --case public-200` |
| TC-2 | AC-2 | workerd returns an HTML response for the public-reader route. | `node packages/web/scripts/verify-worker-runtime.mjs --case html-response` |
| TC-3 | AC-3 | workerd returns HTTP 404 for a nonexistent static resource. | `node packages/web/scripts/verify-worker-runtime.mjs --case missing-static-404` |
| TC-4 | AC-4 | the Worker integration typechecks and serves through workerd. | `pnpm --filter @holocron/web typecheck && node packages/web/scripts/verify-worker-runtime.mjs --case public-200` |

## Reading list

1. See the task PRD references and the existing files named in Scope. [PRIMARY PATTERN]

## Guardrails

### WRITE-ALLOWED

- packages/web/package.json
- pnpm-lock.yaml
- packages/web/vite.config.ts
- packages/web/wrangler.jsonc
- packages/web/scripts/verify-worker-runtime.mjs

### WRITE-PROHIBITED

- packages/platform/**
- packages/web/app/(public)/d/[token]/page.tsx
- packages/web/app/(public)/d/[token]/assets/**
- packages/web/lib/env.server.ts
- packages/web/proxy.ts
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
- **Rationale:** This assignment is the specialist proposal recorded for WEB-001.
- **Reviewer:** Use the matching project-local reviewer; use `security-reviewer` for security-boundary changes.

## Evidence gates

- **AC-1:** `pnpm --dir packages/web exec vinext check && pnpm --filter @holocron/web build:worker && node packages/web/scripts/verify-worker-runtime.mjs --case public-200`
- **AC-2:** `pnpm --filter @holocron/web build:worker && node packages/web/scripts/verify-worker-runtime.mjs --case html-response`
- **AC-3:** `pnpm --filter @holocron/web build:worker && node packages/web/scripts/verify-worker-runtime.mjs --case missing-static-404`
- **AC-4:** `pnpm --filter @holocron/web typecheck && pnpm --filter @holocron/web build:worker && node packages/web/scripts/verify-worker-runtime.mjs --case public-200`
- **Gate 2:** `pnpm --dir packages/web exec vinext check` — Command exits 0 and proves its named real-service path.
- **Gate 3:** `pnpm --filter @holocron/web typecheck` — Command exits 0 and proves its named real-service path.
- **Gate 4:** `pnpm --filter @holocron/web build:worker` — Command exits 0 and proves its named real-service path.
- **Gate 5:** `node packages/web/scripts/verify-worker-runtime.mjs --case public-200` — Command exits 0 and proves its named real-service path.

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

- .spec/prds/web-client/10-technical-requirements/10-routing.md
- .spec/prds/web-client/10-technical-requirements/08-technical-risks.md
- .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/SPRINT.md

### Capabilities

- **CAP-EDGE-01** (enables) — A local workerd process returns real HTTP responses for `/d/share-e2e-figures`.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "WEB-001",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "local_worker": {
      "description": "A repository-built vinext artifact served by real local workerd at `http://127.0.0.1:8788`.",
      "seed_method": "cli",
      "records": [
        "`pnpm --filter @holocron/web build:worker` exits 0",
        "`pnpm --filter @holocron/web dev:worker` listens on port 8788"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN installed workspace dependencies WHEN vinext compatibility and the Worker build run THEN workerd returns HTTP 200 for the public-reader route.",
      "verify": "pnpm --dir packages/web exec vinext check && pnpm --filter @holocron/web build:worker && node packages/web/scripts/verify-worker-runtime.mjs --case public-200",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-001-1",
        "use_case_ref": "UC-READ-01",
        "ac_ref": "AC-1",
        "primary": true,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "local Cloudflare workerd via wrangler",
        "cases": [
          {
            "start_ref": "local_worker",
            "action": {
              "actor": "cli_user",
              "steps": [
                "`pnpm --dir packages/web exec vinext check`",
                "`pnpm --filter @holocron/web build:worker`",
                "`pnpm --filter @holocron/web dev:worker`",
                "`node packages/web/scripts/verify-worker-runtime.mjs --case public-200`"
              ]
            },
            "end_state": {
              "must_observe": [
                "`vinext check: 0`",
                "`HTTP 200`",
                "`http://127.0.0.1:8788/d/share-e2e-figures`"
              ],
              "must_not_observe": [
                "`next dev`",
                "`HTTP 000`",
                "`ECONNREFUSED`",
                "`static response body`",
                "`empty Worker artifact`"
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "vinext cannot build this Next application",
            "wrangler cannot load the built Worker artifact",
            "the verifier substitutes a static server, mock, or canned response"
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
      "description": "GIVEN the Worker build command WHEN local workerd starts THEN the runtime verifier observes a real HTML document response from port 8788.",
      "verify": "pnpm --filter @holocron/web build:worker && node packages/web/scripts/verify-worker-runtime.mjs --case html-response",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-001-2",
        "use_case_ref": "UC-READ-01",
        "ac_ref": "AC-2",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "local Cloudflare workerd via wrangler",
        "cases": [
          {
            "start_ref": "local_worker",
            "action": {
              "actor": "cli_user",
              "steps": [
                "`pnpm --filter @holocron/web build:worker`",
                "`pnpm --filter @holocron/web dev:worker`",
                "`node packages/web/scripts/verify-worker-runtime.mjs --case html-response`"
              ]
            },
            "end_state": {
              "must_observe": [
                "`status: 200`",
                "`content-type: text/html`",
                "`worker: wrangler-local`"
              ],
              "must_not_observe": [
                "`status: 500`",
                "`content-type: application/octet-stream`",
                "`static-server`",
                "`body: empty`",
                "`mocked fetch`"
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "the process is not a real local Worker",
            "the Worker output is not routable",
            "the verifier uses mocked fetch"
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
      "description": "GIVEN local workerd is running WHEN a nonexistent static resource is requested THEN it returns HTTP 404 instead of a process failure.",
      "verify": "pnpm --filter @holocron/web build:worker && node packages/web/scripts/verify-worker-runtime.mjs --case missing-static-404",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-001-3",
        "use_case_ref": "UC-READ-01",
        "ac_ref": "AC-3",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "local Cloudflare workerd via wrangler",
        "cases": [
          {
            "start_ref": "local_worker",
            "action": {
              "actor": "cli_user",
              "steps": [
                "`pnpm --filter @holocron/web build:worker`",
                "`pnpm --filter @holocron/web dev:worker`",
                "`node packages/web/scripts/verify-worker-runtime.mjs --case missing-static-404`"
              ]
            },
            "end_state": {
              "must_observe": [
                "`GET /_next/not-a-real-asset.js`",
                "`status: 404`"
              ],
              "must_not_observe": [
                "`status: 200`",
                "`status: 500`",
                "`ECONNREFUSED`",
                "`static fallback body`",
                "`empty route manifest`"
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "the generated Worker lacks route handling",
            "a static fallback replaces workerd",
            "the check fabricates a 404 response"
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
      "description": "GIVEN the Worker integration WHEN package typecheck and the real runtime verifier run THEN both exit successfully without invoking the Next development server.",
      "verify": "pnpm --filter @holocron/web typecheck && pnpm --filter @holocron/web build:worker && node packages/web/scripts/verify-worker-runtime.mjs --case public-200",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-001-4",
        "use_case_ref": "UC-READ-01",
        "ac_ref": "AC-4",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "local Cloudflare workerd via wrangler",
        "cases": [
          {
            "start_ref": "local_worker",
            "action": {
              "actor": "cli_user",
              "steps": [
                "`pnpm --filter @holocron/web typecheck`",
                "`pnpm --filter @holocron/web build:worker`",
                "`pnpm --filter @holocron/web dev:worker`",
                "`node packages/web/scripts/verify-worker-runtime.mjs --case public-200`"
              ]
            },
            "end_state": {
              "must_observe": [
                "`typecheck: 0`",
                "`status: 200`"
              ],
              "must_not_observe": [
                "`TypeScript error`",
                "`next dev`",
                "`HTTP 000`",
                "`static response body`",
                "`empty Worker artifact`"
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "the build scripts alias Next development mode",
            "workerd cannot execute the artifact",
            "the Worker entrypoint is an empty or static stub",
            "a mocked fetch returns HTTP 200 while workerd is disconnected",
            "the real HTTP assertion is skipped"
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
      "description": "vinext-built workerd returns HTTP 200 for the public-reader route.",
      "verify": "node packages/web/scripts/verify-worker-runtime.mjs --case public-200",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "workerd returns an HTML response for the public-reader route.",
      "verify": "node packages/web/scripts/verify-worker-runtime.mjs --case html-response",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "workerd returns HTTP 404 for a nonexistent static resource.",
      "verify": "node packages/web/scripts/verify-worker-runtime.mjs --case missing-static-404",
      "maps_to_ac": "AC-3"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "primary": false,
      "description": "the Worker integration typechecks and serves through workerd.",
      "verify": "pnpm --filter @holocron/web typecheck && node packages/web/scripts/verify-worker-runtime.mjs --case public-200",
      "maps_to_ac": "AC-4"
    }
  ]
}
-->

</details>
