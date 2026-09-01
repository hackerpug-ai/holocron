# Task WEB-002: Faithful share-token validator lift into the public tree
> Status: 🔴 Needs Fixes
> Commit: 9afa7ed24dffc0e642f6af2474494d3ead467688
> Reviewer: betterauth-reviewer
> Updated: 2026-09-01T06:02:18Z

## What this does

The public-reader tree owns the same deliberately narrow share-token grammar as the retiring reader, so unsafe path text is rejected before a privileged origin URL can be formed.

## Why

PRD references: .spec/prds/web-client/06-uc-read.md#UC-READ-01, .spec/prds/web-client/10-technical-requirements/06-external-dependencies.md, .spec/prds/web-client/10-technical-requirements/08-technical-risks.md#15, .spec/prds/web-client/10-technical-requirements/10-routing.md

## How to verify

`pnpm seed:e2e --json && pnpm --filter @holocron/web build:worker && node packages/web/scripts/verify-share-token-boundary.mjs --case minted-tokens`

## Scope

- packages/web/lib/share-token.ts
- packages/web/scripts/verify-share-token-boundary.mjs

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 01](./SPRINT.md)
> Status: Backlog
> Assignee: `betterauth-implementer`
> Priority: Not specified
> Points: 2
> Wave: A
> Task type: FEATURE
> Proposed by: `betterauth-planner`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Runtime commands

- **Test:** `pnpm seed:e2e --json && pnpm --filter @holocron/web build:worker && node packages/web/scripts/verify-share-token-boundary.mjs --case minted-tokens`
- **Typecheck:** `pnpm --filter @holocron/web typecheck`
- **Lint:** `See Evidence Gates.`

## Outcome

The public-reader tree owns the same deliberately narrow share-token grammar as the retiring reader, so unsafe path text is rejected before a privileged origin URL can be formed.

## Critical constraints

- Copy the incumbent `isOriginShareToken` regex verbatim into a pure public-tree module; do not widen it for legacy e2e fixture names.
- No mock fetch, in-memory Worker, canned token result, skipped case, test-only export, or fake origin response.
- A valid token is not authorization: only the future origin client may attach Access credentials, after validation.

## Done when

- [ ] AC-1: GIVEN seeded current token shapes WHEN the built Worker handles their public document URLs THEN `share-e2e-figures`, `share-e2e-plain`, and the seeded `mcp-` UUID all reach the real origin-backed route rather than being rejected by a divergent web-only grammar.
- [ ] AC-2: GIVEN the real Worker and origin are running WHEN a never-minted token is requested THEN the public route is a real HTTP 404 and no origin article request is observed.
- [ ] AC-3: GIVEN a hostile encoded traversal token WHEN it targets the Worker document route THEN the Worker returns HTTP 404 and constructs no request to an origin article path.
- [ ] AC-4: GIVEN exact incumbent token grammar is required WHEN a real Worker build is inspected and exercised THEN only `mcp-`, `share-`, bare UUID, and the existing readable `share-<segment>-<segment>` forms resolve; broad lookalikes do not.
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Specification

**Objective:** PRD references: .spec/prds/web-client/06-uc-read.md#UC-READ-01, .spec/prds/web-client/10-technical-requirements/06-external-dependencies.md, .spec/prds/web-client/10-technical-requirements/08-technical-risks.md#15, .spec/prds/web-client/10-technical-requirements/10-routing.md

**Success state:** The public-reader tree owns the same deliberately narrow share-token grammar as the retiring reader, so unsafe path text is rejected before a privileged origin URL can be formed.

## Acceptance criteria

### AC-1: GIVEN seeded current token shapes WHEN the built Worker handles their public document URLs THEN `share-e2e-figures`, `share-e2e-plain`, and the seeded `mcp-` UUID all reach the real origin-backed route rather than being rejected by a divergent web-only grammar. [PRIMARY]

- **GIVEN:** seeded current token shapes
- **WHEN:** the built Worker handles their public document URLs
- **THEN:** `share-e2e-figures`, `share-e2e-plain`, and the seeded `mcp-` UUID all reach the real origin-backed route rather than being rejected by a divergent web-only grammar.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** local Cloudflare workerd plus real seeded platform origin
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm seed:e2e --json && pnpm --filter @holocron/web build:worker && node packages/web/scripts/verify-share-token-boundary.mjs --case minted-tokens`

#### Scenario contract

```json
{
  "id": "SC-WEB-002-1",
  "use_case_ref": "UC-READ-01",
  "ac_ref": "AC-1",
  "primary": true,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "local Cloudflare workerd plus real seeded platform origin",
  "cases": [
    {
      "start_ref": "seeded_tokens",
      "action": {
        "actor": "cli_user",
        "steps": [
          "`pnpm seed:e2e --json`",
          "`bun packages/platform/src/index.ts`",
          "`pnpm --filter @holocron/web build:worker`",
          "`pnpm --filter @holocron/web dev:worker`",
          "`node packages/web/scripts/verify-share-token-boundary.mjs --case minted-tokens`"
        ]
      },
      "end_state": {
        "must_observe": [
          "`share-e2e-figures: 200`",
          "`share-e2e-plain: 200`",
          "`mcp-00000000-0000-4000-8000-b0000000000a: 200`"
        ],
        "must_not_observe": [
          "`grammar-divergence`",
          "`HTTP 404`",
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
      "the web regex omits a production `mcp-` token shape",
      "the readable seeded token branch is accidentally rejected",
      "the check bypasses workerd or replaces the origin response"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "topology": "single-node"
}
```

### AC-2: GIVEN the real Worker and origin are running WHEN a never-minted token is requested THEN the public route is a real HTTP 404 and no origin article request is observed.

- **GIVEN:** the real Worker and origin are running
- **WHEN:** a never-minted token is requested
- **THEN:** the public route is a real HTTP 404 and no origin article request is observed.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** local Cloudflare workerd plus real platform origin
- **TDD_STATE:** `none`
- **VERIFY:** `node packages/web/scripts/verify-share-token-boundary.mjs --case never-minted`

#### Scenario contract

```json
{
  "id": "SC-WEB-002-2",
  "use_case_ref": "UC-READ-01",
  "ac_ref": "AC-2",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "local Cloudflare workerd plus real platform origin",
  "cases": [
    {
      "start_ref": "built_public_worker",
      "action": {
        "actor": "cli_user",
        "steps": [
          "`bun packages/platform/src/index.ts`",
          "`pnpm --filter @holocron/web build:worker`",
          "`pnpm --filter @holocron/web dev:worker`",
          "`node packages/web/scripts/verify-share-token-boundary.mjs --case never-minted`"
        ]
      },
      "end_state": {
        "must_observe": [
          "`status: 404`",
          "`origin-article-requests: 0`"
        ],
        "must_not_observe": [
          "`status: 200`",
          "`GET /article/never-existed`",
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
      "the validator accepts arbitrary hyphenated text",
      "the page fetches the origin before deciding token validity",
      "a disconnected Worker, mock/stubbed origin, empty response, or static-server 404 is accepted as proof",
      "an origin log is fabricated rather than read from the real process"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "topology": "single-node"
}
```

### AC-3: GIVEN a hostile encoded traversal token WHEN it targets the Worker document route THEN the Worker returns HTTP 404 and constructs no request to an origin article path.

- **GIVEN:** a hostile encoded traversal token
- **WHEN:** it targets the Worker document route
- **THEN:** the Worker returns HTTP 404 and constructs no request to an origin article path.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** local Cloudflare workerd plus real platform origin
- **TDD_STATE:** `none`
- **VERIFY:** `node packages/web/scripts/verify-share-token-boundary.mjs --case traversal`

#### Scenario contract

```json
{
  "id": "SC-WEB-002-3",
  "use_case_ref": "UC-READ-01",
  "ac_ref": "AC-3",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "local Cloudflare workerd plus real platform origin",
  "cases": [
    {
      "start_ref": "built_public_worker",
      "action": {
        "actor": "cli_user",
        "steps": [
          "`bun packages/platform/src/index.ts`",
          "`pnpm --filter @holocron/web build:worker`",
          "`pnpm --filter @holocron/web dev:worker`",
          "`node packages/web/scripts/verify-share-token-boundary.mjs --case traversal`"
        ]
      },
      "end_state": {
        "must_observe": [
          "`status: 404`",
          "`origin-article-requests: 0`"
        ],
        "must_not_observe": [
          "`GET /article/`",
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
      "a route parameter is interpolated into an origin URL before validation",
      "encoded slashes are normalized into an accepted token",
      "the verifier substitutes a mock request recorder"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "topology": "single-node"
}
```

### AC-4: GIVEN exact incumbent token grammar is required WHEN a real Worker build is inspected and exercised THEN only `mcp-`, `share-`, bare UUID, and the existing readable `share-<segment>-<segment>` forms resolve; broad lookalikes do not.

- **GIVEN:** exact incumbent token grammar is required
- **WHEN:** a real Worker build is inspected and exercised
- **THEN:** only `mcp-`, `share-`, bare UUID, and the existing readable `share-<segment>-<segment>` forms resolve; broad lookalikes do not.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** local Cloudflare workerd plus real seeded platform origin
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm --filter @holocron/web typecheck && node packages/web/scripts/verify-share-token-boundary.mjs --case grammar-matrix`

#### Scenario contract

```json
{
  "id": "SC-WEB-002-4",
  "use_case_ref": "UC-READ-01",
  "ac_ref": "AC-4",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "local Cloudflare workerd plus real seeded platform origin",
  "cases": [
    {
      "start_ref": "seeded_tokens",
      "action": {
        "actor": "cli_user",
        "steps": [
          "`pnpm --filter @holocron/web typecheck`",
          "`bun packages/platform/src/index.ts`",
          "`pnpm --filter @holocron/web build:worker`",
          "`pnpm --filter @holocron/web dev:worker`",
          "`node packages/web/scripts/verify-share-token-boundary.mjs --case grammar-matrix`"
        ]
      },
      "end_state": {
        "must_observe": [
          "`accepted: 4`",
          "`rejected: 4`",
          "`origin-article-requests-for-rejected: 0`"
        ],
        "must_not_observe": [
          "`accepted: tok-abc`",
          "`accepted: share-e2e-legacy`",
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
      "the regex is widened to rescue stale fixtures",
      "case or UUID shape drift changes accepted real links",
      "a disconnected Worker, mock/stubbed origin, empty response, or static server is accepted as the grammar matrix",
      "only unit-level regex calls are used without the real consumer path"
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
| TC-1 | AC-1 | Seeded readable and production-shaped minted tokens resolve through real workerd. | `node packages/web/scripts/verify-share-token-boundary.mjs --case minted-tokens` |
| TC-2 | AC-2 | A never-minted token produces no real origin article request. | `node packages/web/scripts/verify-share-token-boundary.mjs --case never-minted` |
| TC-3 | AC-3 | Encoded traversal produces no real origin article request. | `node packages/web/scripts/verify-share-token-boundary.mjs --case traversal` |
| TC-4 | AC-4 | The exact grammar matrix holds through the live public route. | `node packages/web/scripts/verify-share-token-boundary.mjs --case grammar-matrix` |


## Remediation Trail
| Cycle | FIX | Failed Reqs | Reviewer | At |
|-------|-----|-------------|----------|----|
| — | — | — | betterauth-reviewer | 2026-09-01T06:02:18Z |
## Reading list

1. packages/docs-reader/src/reader.ts:7-33 [PRIMARY PATTERN]
2. packages/docs-reader/tests/docs-reader-worker.test.ts:43-51
3. packages/web/app/(public)/d/[token]/page.tsx

## Guardrails

### WRITE-ALLOWED

- packages/web/lib/share-token.ts
- packages/web/scripts/verify-share-token-boundary.mjs

### WRITE-PROHIBITED

- packages/docs-reader/**
- packages/platform/**
- packages/web/app/(public)/d/[token]/page.tsx
- packages/web/app/(public)/d/[token]/assets/[id]/route.ts
- packages/web/lib/env.server.ts
- packages/web/lib/public-reader/origin.ts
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

- **Implementer:** `betterauth-implementer`
- **Planner provenance:** `betterauth-planner`
- **Rationale:** This assignment is the specialist proposal recorded for WEB-002.
- **Reviewer:** Use the matching project-local reviewer; use `security-reviewer` for security-boundary changes.

## Evidence gates

- **AC-1:** `pnpm seed:e2e --json && pnpm --filter @holocron/web build:worker && node packages/web/scripts/verify-share-token-boundary.mjs --case minted-tokens`
- **AC-2:** `node packages/web/scripts/verify-share-token-boundary.mjs --case never-minted`
- **AC-3:** `node packages/web/scripts/verify-share-token-boundary.mjs --case traversal`
- **AC-4:** `pnpm --filter @holocron/web typecheck && node packages/web/scripts/verify-share-token-boundary.mjs --case grammar-matrix`
- **Gate 2:** `pnpm --filter @holocron/web typecheck` — Command exits 0 and proves its named real-service path.
- **Gate 3:** `pnpm --filter @holocron/web build:worker` — Command exits 0 and proves its named real-service path.
- **Gate 4:** `node packages/web/scripts/verify-share-token-boundary.mjs --case minted-tokens` — Command exits 0 and proves its named real-service path.
- **Gate 5:** `node packages/web/scripts/verify-share-token-boundary.mjs --case traversal` — Command exits 0 and proves its named real-service path.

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

- .spec/prds/web-client/06-uc-read.md#UC-READ-01
- .spec/prds/web-client/10-technical-requirements/06-external-dependencies.md
- .spec/prds/web-client/10-technical-requirements/08-technical-risks.md#15
- .spec/prds/web-client/10-technical-requirements/10-routing.md

### Capabilities

- **CAP-AUTH-05** (enables) — Only a token matching the incumbent origin grammar is eligible for a public-reader origin request.
- **CAP-AUTH-02** (preserves) — Valid anonymous share links retain their production token shapes without introducing identity state.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "WEB-002",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "seeded_tokens": {
      "seed_method": "cli",
      "description": "The real non-production Postgres seed from `pnpm seed:e2e --json` reports the three named tokens and starts a non-empty seeded database; it is invalid if documents or token rows are empty."
    },
    "built_public_worker": {
      "seed_method": "cli",
      "description": "The vinext artifact from WEB-001 is built, then `wrangler dev --local` owns port 8788 before verification; the verifier rejects a disconnected port, empty listener, mock origin, stub response, or static server."
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN seeded current token shapes WHEN the built Worker handles their public document URLs THEN `share-e2e-figures`, `share-e2e-plain`, and the seeded `mcp-` UUID all reach the real origin-backed route rather than being rejected by a divergent web-only grammar.",
      "verify": "pnpm seed:e2e --json && pnpm --filter @holocron/web build:worker && node packages/web/scripts/verify-share-token-boundary.mjs --case minted-tokens",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-002-1",
        "use_case_ref": "UC-READ-01",
        "ac_ref": "AC-1",
        "primary": true,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "local Cloudflare workerd plus real seeded platform origin",
        "cases": [
          {
            "start_ref": "seeded_tokens",
            "action": {
              "actor": "cli_user",
              "steps": [
                "`pnpm seed:e2e --json`",
                "`bun packages/platform/src/index.ts`",
                "`pnpm --filter @holocron/web build:worker`",
                "`pnpm --filter @holocron/web dev:worker`",
                "`node packages/web/scripts/verify-share-token-boundary.mjs --case minted-tokens`"
              ]
            },
            "end_state": {
              "must_observe": [
                "`share-e2e-figures: 200`",
                "`share-e2e-plain: 200`",
                "`mcp-00000000-0000-4000-8000-b0000000000a: 200`"
              ],
              "must_not_observe": [
                "`grammar-divergence`",
                "`HTTP 404`",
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
            "the web regex omits a production `mcp-` token shape",
            "the readable seeded token branch is accidentally rejected",
            "the check bypasses workerd or replaces the origin response"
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
      "description": "GIVEN the real Worker and origin are running WHEN a never-minted token is requested THEN the public route is a real HTTP 404 and no origin article request is observed.",
      "verify": "node packages/web/scripts/verify-share-token-boundary.mjs --case never-minted",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-002-2",
        "use_case_ref": "UC-READ-01",
        "ac_ref": "AC-2",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "local Cloudflare workerd plus real platform origin",
        "cases": [
          {
            "start_ref": "built_public_worker",
            "action": {
              "actor": "cli_user",
              "steps": [
                "`bun packages/platform/src/index.ts`",
                "`pnpm --filter @holocron/web build:worker`",
                "`pnpm --filter @holocron/web dev:worker`",
                "`node packages/web/scripts/verify-share-token-boundary.mjs --case never-minted`"
              ]
            },
            "end_state": {
              "must_observe": [
                "`status: 404`",
                "`origin-article-requests: 0`"
              ],
              "must_not_observe": [
                "`status: 200`",
                "`GET /article/never-existed`",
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
            "the validator accepts arbitrary hyphenated text",
            "the page fetches the origin before deciding token validity",
            "a disconnected Worker, mock/stubbed origin, empty response, or static-server 404 is accepted as proof",
            "an origin log is fabricated rather than read from the real process"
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
      "description": "GIVEN a hostile encoded traversal token WHEN it targets the Worker document route THEN the Worker returns HTTP 404 and constructs no request to an origin article path.",
      "verify": "node packages/web/scripts/verify-share-token-boundary.mjs --case traversal",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-002-3",
        "use_case_ref": "UC-READ-01",
        "ac_ref": "AC-3",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "local Cloudflare workerd plus real platform origin",
        "cases": [
          {
            "start_ref": "built_public_worker",
            "action": {
              "actor": "cli_user",
              "steps": [
                "`bun packages/platform/src/index.ts`",
                "`pnpm --filter @holocron/web build:worker`",
                "`pnpm --filter @holocron/web dev:worker`",
                "`node packages/web/scripts/verify-share-token-boundary.mjs --case traversal`"
              ]
            },
            "end_state": {
              "must_observe": [
                "`status: 404`",
                "`origin-article-requests: 0`"
              ],
              "must_not_observe": [
                "`GET /article/`",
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
            "a route parameter is interpolated into an origin URL before validation",
            "encoded slashes are normalized into an accepted token",
            "the verifier substitutes a mock request recorder"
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
      "description": "GIVEN exact incumbent token grammar is required WHEN a real Worker build is inspected and exercised THEN only `mcp-`, `share-`, bare UUID, and the existing readable `share-<segment>-<segment>` forms resolve; broad lookalikes do not.",
      "verify": "pnpm --filter @holocron/web typecheck && node packages/web/scripts/verify-share-token-boundary.mjs --case grammar-matrix",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-002-4",
        "use_case_ref": "UC-READ-01",
        "ac_ref": "AC-4",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "local Cloudflare workerd plus real seeded platform origin",
        "cases": [
          {
            "start_ref": "seeded_tokens",
            "action": {
              "actor": "cli_user",
              "steps": [
                "`pnpm --filter @holocron/web typecheck`",
                "`bun packages/platform/src/index.ts`",
                "`pnpm --filter @holocron/web build:worker`",
                "`pnpm --filter @holocron/web dev:worker`",
                "`node packages/web/scripts/verify-share-token-boundary.mjs --case grammar-matrix`"
              ]
            },
            "end_state": {
              "must_observe": [
                "`accepted: 4`",
                "`rejected: 4`",
                "`origin-article-requests-for-rejected: 0`"
              ],
              "must_not_observe": [
                "`accepted: tok-abc`",
                "`accepted: share-e2e-legacy`",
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
            "the regex is widened to rescue stale fixtures",
            "case or UUID shape drift changes accepted real links",
            "a disconnected Worker, mock/stubbed origin, empty response, or static server is accepted as the grammar matrix",
            "only unit-level regex calls are used without the real consumer path"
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
      "description": "Seeded readable and production-shaped minted tokens resolve through real workerd.",
      "verify": "node packages/web/scripts/verify-share-token-boundary.mjs --case minted-tokens",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "A never-minted token produces no real origin article request.",
      "verify": "node packages/web/scripts/verify-share-token-boundary.mjs --case never-minted",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "Encoded traversal produces no real origin article request.",
      "verify": "node packages/web/scripts/verify-share-token-boundary.mjs --case traversal",
      "maps_to_ac": "AC-3"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "primary": false,
      "description": "The exact grammar matrix holds through the live public route.",
      "verify": "node packages/web/scripts/verify-share-token-boundary.mjs --case grammar-matrix",
      "maps_to_ac": "AC-4"
    }
  ]
}
-->

</details>
