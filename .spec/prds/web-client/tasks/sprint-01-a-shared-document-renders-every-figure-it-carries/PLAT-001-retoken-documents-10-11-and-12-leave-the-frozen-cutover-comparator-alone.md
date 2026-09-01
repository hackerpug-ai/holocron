# Task PLAT-001: Retoken documents 10, 11 and 12; leave the frozen cutover comparator alone
> Status: ✅ Completed
> Commit: ad53f478a060ca9bd7b492d724f729cf8676427e
> Reviewer: mastra-reviewer
> Completed: 2026-09-01T06:07:06Z

## What this does

Two consecutive real `seed:e2e --reset --json` runs leave exactly 17 documents, the three exact replacement tokens each occur once, and the frozen comparator still occurs once.

## Why

Retoken only seeded documents 10, 11 and 12 to the three committed reader fixtures while preserving the frozen document-1 comparator and the 17-document corpus.

## How to verify

`PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t 'PLAT-001 AC-1'`

## Scope

- packages/platform/src/db/seed-e2e.ts (MODIFY)
- packages/platform/src/cli/__tests__/seed-e2e.test.ts (MODIFY)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 01](./SPRINT.md)
> Status: Backlog
> Assignee: `mastra-implementer`
> Priority: P0
> Points: 2
> Wave: A
> Task type: FEATURE
> Proposed by: `mastra-planner`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Runtime commands

- **Test:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t 'PLAT-001 AC-1'`
- **Typecheck:** `pnpm --dir packages/platform typecheck`
- **Lint:** `pnpm exec biome check packages/platform/src/db/seed-e2e.ts packages/platform/src/cli/__tests__/seed-e2e.test.ts`

## Outcome

Two consecutive real `seed:e2e --reset --json` runs leave exactly 17 documents, the three exact replacement tokens each occur once, and the frozen comparator still occurs once.

## Critical constraints

- MUST preserve the exact frozen comparator token on document 1.
- MUST keep the seeded document count at 17.
- MUST prove all token assertions by running the real seed CLI against real non-production Postgres.
- NEVER modify packages/docs-reader/src/reader.ts or widen ORIGIN_SHARE_TOKEN_RE.
- NEVER retoken any seeded document except documents 10, 11 and 12.
- NEVER replace Postgres assertions with mocked clients, in-memory collections, snapshots alone, skips or canned CLI output.
- STRICTLY limit implementation to the existing seed token assignment and its live CLI integration test.

## Done when

- [ ] AC-1: their tokens are exactly the production-shape, plain and figures tokens committed by Sprint 01
- [ ] AC-2: document 1 still carries the exact frozen comparator token
- [ ] AC-3: the corpus has 17 documents and exactly `share-e2e-figures` plus `share-e2e-plain`
- [ ] AC-4: the exact token matrix, count and nonempty seed fingerprint remain unchanged
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Specification

**Objective:** Retoken only seeded documents 10, 11 and 12 to the three committed reader fixtures while preserving the frozen document-1 comparator and the 17-document corpus.

**Success state:** Two consecutive real `seed:e2e --reset --json` runs leave exactly 17 documents, the three exact replacement tokens each occur once, and the frozen comparator still occurs once.

## Acceptance criteria

### AC-1: The three target documents receive their exact committed tokens [PRIMARY]

- **GIVEN:** the shared `seeded_token_matrix` fixture in real non-production Postgres
- **WHEN:** `pnpm seed:e2e --reset --json` completes and documents 10, 11 and 12 are queried by id
- **THEN:** their tokens are exactly the production-shape, plain and figures tokens committed by Sprint 01
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real seed:e2e CLI and real Postgres holocron_nonprod
- **TDD_STATE:** `none`
- **VERIFY:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t 'PLAT-001 AC-1'`

#### Scenario contract

```json
{
  "tier": "visible",
  "test_tier": "integration",
  "primary": true,
  "verification_service": "real seed:e2e CLI and real Postgres holocron_nonprod",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the seeder returns canned success without inserting rows",
      "the test uses a mocked Postgres client",
      "any one of documents 10, 11 or 12 is omitted from the retoken update"
    ]
  },
  "evidence": {
    "artifact_type": "db_query",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded_token_matrix",
      "action": {
        "actor": "cli_user",
        "steps": [
          "run `pnpm seed:e2e --reset --json` against the configured non-production database",
          "query share_token for document ids ending `00a`, `00b` and `00c`"
        ]
      },
      "end_state": {
        "must_observe": [
          "document 10 returns `mcp-00000000-0000-4000-8000-b0000000000a`",
          "document 11 returns `share-e2e-plain`",
          "document 12 returns `share-e2e-figures`",
          "each exact token has count 1"
        ],
        "must_not_observe": [
          "any target token query returns 0 rows",
          "an empty share_token on documents 10, 11 or 12",
          "the obsolete `e2e-share-token-` prefix on documents 10, 11 or 12"
        ]
      }
    }
  ],
  "id": "SC-PLAT-001-1"
}
```

### AC-2: The frozen cutover comparator remains byte-exact

- **GIVEN:** the shared `seeded_token_matrix` fixture and the committed Sprint 29 comparator artifact
- **WHEN:** the seed reset finishes and document 1 is queried
- **THEN:** document 1 still carries the exact frozen comparator token
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real seed:e2e CLI, real Postgres and committed comparator file
- **TDD_STATE:** `none`
- **VERIFY:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t 'PLAT-001 AC-2'`

#### Scenario contract

```json
{
  "tier": "visible",
  "test_tier": "integration",
  "primary": false,
  "verification_service": "real seed:e2e CLI, real Postgres and committed comparator file",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the retoken loop rewrites every seeded document",
      "the comparator check reads a static expected object instead of Postgres",
      "the frozen artifact is silently rewritten to match a changed token"
    ]
  },
  "evidence": {
    "artifact_type": "file_artifact",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded_token_matrix",
      "action": {
        "actor": "cli_user",
        "steps": [
          "run the real reset seed",
          "read the comparator token from packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json",
          "query document 1 share_token from Postgres"
        ]
      },
      "end_state": {
        "must_observe": [
          "the database token is `e2e-share-token-00000000-0000-4000-8000-000000000001`",
          "the committed comparator token is `e2e-share-token-00000000-0000-4000-8000-000000000001`",
          "the matching database row count is 1"
        ],
        "must_not_observe": [
          "the frozen comparator row count is 0",
          "an empty comparator token",
          "a modified Sprint 29 comparator artifact"
        ]
      }
    }
  ],
  "id": "SC-PLAT-001-2"
}
```

### AC-3: The corpus keeps 17 documents and exactly two readable share fixtures

- **GIVEN:** the shared `seeded_token_matrix` fixture
- **WHEN:** the completed seed is counted and tokens beginning `share-e2e` are ordered
- **THEN:** the corpus has 17 documents and exactly `share-e2e-figures` plus `share-e2e-plain`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real seed:e2e CLI and real Postgres holocron_nonprod
- **TDD_STATE:** `none`
- **VERIFY:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t 'PLAT-001 AC-3'`

#### Scenario contract

```json
{
  "tier": "visible",
  "test_tier": "integration",
  "primary": false,
  "verification_service": "real seed:e2e CLI and real Postgres holocron_nonprod",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "retokening inserts replacement rows instead of updating existing rows",
      "the count is asserted from a static JSON fixture",
      "a third readable share-e2e token is accidentally minted"
    ]
  },
  "evidence": {
    "artifact_type": "db_query",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded_token_matrix",
      "action": {
        "actor": "cli_user",
        "steps": [
          "run the real reset seed",
          "SELECT count(*) FROM documents",
          "SELECT share_token FROM documents WHERE share_token LIKE 'share-e2e%' ORDER BY share_token"
        ]
      },
      "end_state": {
        "must_observe": [
          "`SELECT count(*) FROM documents` returns 17",
          "the prefix query returns exactly 2 rows",
          "the ordered values are `share-e2e-figures` and `share-e2e-plain`"
        ],
        "must_not_observe": [
          "document count 0",
          "document count 18",
          "a third `share-e2e` token"
        ]
      }
    }
  ],
  "id": "SC-PLAT-001-3"
}
```

### AC-4: A second reset seed converges to the same token matrix

- **GIVEN:** the shared fixture has already been seeded once
- **WHEN:** `pnpm seed:e2e --reset --json` runs a second time
- **THEN:** the exact token matrix, count and nonempty seed fingerprint remain unchanged
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real seed:e2e CLI and real Postgres holocron_nonprod
- **TDD_STATE:** `none`
- **VERIFY:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t 'PLAT-001 AC-4'`

#### Scenario contract

```json
{
  "tier": "visible",
  "test_tier": "integration",
  "primary": false,
  "verification_service": "real seed:e2e CLI and real Postgres holocron_nonprod",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the second run appends duplicate documents",
      "the CLI prints a fixed fingerprint unrelated to database state",
      "reset omits one of the three retokened rows"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded_token_matrix",
      "action": {
        "actor": "cli_user",
        "steps": [
          "capture the first real seed JSON and queried token matrix",
          "run the reset seed again",
          "capture the second JSON and queried token matrix"
        ]
      },
      "end_state": {
        "must_observe": [
          "both reports contain `documents` = 17",
          "both reports contain the same nonempty `seed_fingerprint`",
          "both database snapshots contain the same 4 exact tokens for documents 1, 10, 11 and 12"
        ],
        "must_not_observe": [
          "an empty seed_fingerprint",
          "a second-run document count of 0",
          "duplicate rows for any exact target token"
        ]
      }
    }
  ],
  "id": "SC-PLAT-001-4"
}
```

## Test criteria

| ID | Maps to | Boolean criterion | Verify |
|---|---|---|---|
| TC-1 | AC-1 | Documents 10, 11 and 12 each hold their exact committed token after the real reset seed. | `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t 'PLAT-001 AC-1'` |
| TC-2 | AC-2 | Document 1 and the committed comparator artifact retain the exact frozen token. | `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t 'PLAT-001 AC-2'` |
| TC-3 | AC-3 | The live database contains 17 documents and exactly two `share-e2e` tokens. | `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t 'PLAT-001 AC-3'` |
| TC-4 | AC-4 | Two reset seeds produce the same token matrix and nonempty fingerprint. | `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t 'PLAT-001 AC-4'` |

## Reading list

1. `packages/platform/src/db/seed-e2e.ts` — [PRIMARY PATTERN] Existing deterministic document ids, token generation, reset transaction and seed fingerprint.
2. `packages/platform/src/cli/__tests__/seed-e2e.test.ts` — Real CLI and psql live-lane conventions; production-target refusal and idempotency assertions.
3. `packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json` — Immutable frozen comparator token.
4. `packages/docs-reader/src/reader.ts` — Read-only reference for the incumbent token grammar; do not modify it.

## Guardrails

### WRITE-ALLOWED

- packages/platform/src/db/seed-e2e.ts (MODIFY)
- packages/platform/src/cli/__tests__/seed-e2e.test.ts (MODIFY)

### WRITE-PROHIBITED

- packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json
- packages/docs-reader/**
- packages/web/**
- packages/mobile/**
- Any file not listed in write_allowed

## Code pattern and design

### References

- .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/SPRINT.md — Retoken, do not widen

### Pattern

Existing `seededDocuments` construction plus real CLI integration assertions.

**Pattern source:** packages/platform/src/db/seed-e2e.ts

### Interaction notes

- Update three deterministic seed records in place. Preserve every other seeded field and row.

**Anti-pattern:** Changing the production token validator to admit obsolete `e2e-share-token-*` fixtures.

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

- **Implementer:** `mastra-implementer`
- **Planner provenance:** `mastra-planner`
- **Rationale:** This is the smallest real Postgres and Bun CLI change inside packages/platform; mastra-implementer owns the device-platform seed contract.
- **Reviewer:** Use the matching project-local reviewer; use `security-reviewer` for security-boundary changes.

## Evidence gates

- **AC-1:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t 'PLAT-001 AC-1'`
- **AC-2:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t 'PLAT-001 AC-2'`
- **AC-3:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t 'PLAT-001 AC-3'`
- **AC-4:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t 'PLAT-001 AC-4'`
- **live-seed-contract:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts` — exit 0 with no skipped tests
- **typecheck:** `pnpm --dir packages/platform typecheck` — exit 0
- **lint:** `pnpm exec biome check packages/platform/src/db/seed-e2e.ts packages/platform/src/cli/__tests__/seed-e2e.test.ts` — exit 0
- **stub-scan:** `rg -n 'mock|stub|skip|todo|fake success|placeholder' packages/platform/src/db/seed-e2e.ts packages/platform/src/cli/__tests__/seed-e2e.test.ts` — No newly introduced mocked, skipped, placeholder or fake-success path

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

- PLAT-002
- WEB-004
- WEB-010

## Notes

### PRD references

- .spec/prds/web-client/README.md — blocking prerequisite 4
- .spec/prds/web-client/06-uc-read.md — UC-READ-01
- .spec/prds/web-client/10-technical-requirements/09-capability-chains.md — CAP-EDGE-01 and CAP-AUTH-02
- .spec/prds/web-client/11-e2e-testing-criteria.md — T-READ-001 and T-READ-002
- .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/SPRINT.md — load-bearing token ruling and gate steps 2-5

### Boundary contracts

- Document 10 must use `mcp-00000000-0000-4000-8000-b0000000000a`.
- Document 11 must use `share-e2e-plain`; document 12 must use `share-e2e-figures`.
- Document 1 must retain `e2e-share-token-00000000-0000-4000-8000-000000000001`, the frozen cutover comparator also pinned by the Sprint 29 fixture.
- The seed corpus remains exactly 17 documents; this task updates tokens, not rows.
- The production token grammar is consumed unchanged; this task must not widen it for an obsolete fixture prefix.

### Provides

- seed-document-10-production-mcp-token
- seed-document-11-share-e2e-plain-token
- seed-document-12-share-e2e-figures-token
- unchanged-frozen-cutover-comparator-token

### Consumes

- existing-seed-e2e-17-document-corpus
- existing-public-reader-token-grammar

### Capabilities

- CAP-EDGE-01
- CAP-AUTH-02

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "PLAT-001",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "seeded_token_matrix": {
      "description": "The real 17-document corpus produced by `pnpm seed:e2e --reset --json` in an isolated non-production Postgres database.",
      "seed_method": "cli",
      "records": [
        "document 1 has id `00000000-0000-4000-8000-b00000000001` and frozen token `e2e-share-token-00000000-0000-4000-8000-000000000001`",
        "document 10 has id `00000000-0000-4000-8000-b0000000000a`",
        "document 11 has id `00000000-0000-4000-8000-b0000000000b`",
        "document 12 has id `00000000-0000-4000-8000-b0000000000c`",
        "the corpus contains exactly 17 documents"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "their tokens are exactly the production-shape, plain and figures tokens committed by Sprint 01",
      "verify": "PLATFORM_IT=1 DATABASE_URL=\"${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}\" pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t 'PLAT-001 AC-1'",
      "maps_to_ac": null,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": true,
        "verification_service": "real seed:e2e CLI and real Postgres holocron_nonprod",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the seeder returns canned success without inserting rows",
            "the test uses a mocked Postgres client",
            "any one of documents 10, 11 or 12 is omitted from the retoken update"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded_token_matrix",
            "action": {
              "actor": "cli_user",
              "steps": [
                "run `pnpm seed:e2e --reset --json` against the configured non-production database",
                "query share_token for document ids ending `00a`, `00b` and `00c`"
              ]
            },
            "end_state": {
              "must_observe": [
                "document 10 returns `mcp-00000000-0000-4000-8000-b0000000000a`",
                "document 11 returns `share-e2e-plain`",
                "document 12 returns `share-e2e-figures`",
                "each exact token has count 1"
              ],
              "must_not_observe": [
                "any target token query returns 0 rows",
                "an empty share_token on documents 10, 11 or 12",
                "the obsolete `e2e-share-token-` prefix on documents 10, 11 or 12"
              ]
            }
          }
        ],
        "id": "SC-PLAT-001-1"
      }
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "document 1 still carries the exact frozen comparator token",
      "verify": "PLATFORM_IT=1 DATABASE_URL=\"${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}\" pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t 'PLAT-001 AC-2'",
      "maps_to_ac": null,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": false,
        "verification_service": "real seed:e2e CLI, real Postgres and committed comparator file",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the retoken loop rewrites every seeded document",
            "the comparator check reads a static expected object instead of Postgres",
            "the frozen artifact is silently rewritten to match a changed token"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded_token_matrix",
            "action": {
              "actor": "cli_user",
              "steps": [
                "run the real reset seed",
                "read the comparator token from packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json",
                "query document 1 share_token from Postgres"
              ]
            },
            "end_state": {
              "must_observe": [
                "the database token is `e2e-share-token-00000000-0000-4000-8000-000000000001`",
                "the committed comparator token is `e2e-share-token-00000000-0000-4000-8000-000000000001`",
                "the matching database row count is 1"
              ],
              "must_not_observe": [
                "the frozen comparator row count is 0",
                "an empty comparator token",
                "a modified Sprint 29 comparator artifact"
              ]
            }
          }
        ],
        "id": "SC-PLAT-001-2"
      }
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "the corpus has 17 documents and exactly `share-e2e-figures` plus `share-e2e-plain`",
      "verify": "PLATFORM_IT=1 DATABASE_URL=\"${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}\" pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t 'PLAT-001 AC-3'",
      "maps_to_ac": null,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": false,
        "verification_service": "real seed:e2e CLI and real Postgres holocron_nonprod",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "retokening inserts replacement rows instead of updating existing rows",
            "the count is asserted from a static JSON fixture",
            "a third readable share-e2e token is accidentally minted"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded_token_matrix",
            "action": {
              "actor": "cli_user",
              "steps": [
                "run the real reset seed",
                "SELECT count(*) FROM documents",
                "SELECT share_token FROM documents WHERE share_token LIKE 'share-e2e%' ORDER BY share_token"
              ]
            },
            "end_state": {
              "must_observe": [
                "`SELECT count(*) FROM documents` returns 17",
                "the prefix query returns exactly 2 rows",
                "the ordered values are `share-e2e-figures` and `share-e2e-plain`"
              ],
              "must_not_observe": [
                "document count 0",
                "document count 18",
                "a third `share-e2e` token"
              ]
            }
          }
        ],
        "id": "SC-PLAT-001-3"
      }
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "the exact token matrix, count and nonempty seed fingerprint remain unchanged",
      "verify": "PLATFORM_IT=1 DATABASE_URL=\"${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}\" pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t 'PLAT-001 AC-4'",
      "maps_to_ac": null,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": false,
        "verification_service": "real seed:e2e CLI and real Postgres holocron_nonprod",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the second run appends duplicate documents",
            "the CLI prints a fixed fingerprint unrelated to database state",
            "reset omits one of the three retokened rows"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded_token_matrix",
            "action": {
              "actor": "cli_user",
              "steps": [
                "capture the first real seed JSON and queried token matrix",
                "run the reset seed again",
                "capture the second JSON and queried token matrix"
              ]
            },
            "end_state": {
              "must_observe": [
                "both reports contain `documents` = 17",
                "both reports contain the same nonempty `seed_fingerprint`",
                "both database snapshots contain the same 4 exact tokens for documents 1, 10, 11 and 12"
              ],
              "must_not_observe": [
                "an empty seed_fingerprint",
                "a second-run document count of 0",
                "duplicate rows for any exact target token"
              ]
            }
          }
        ],
        "id": "SC-PLAT-001-4"
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "primary": false,
      "description": "Documents 10, 11 and 12 each hold their exact committed token after the real reset seed.",
      "verify": "PLATFORM_IT=1 DATABASE_URL=\"${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}\" pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t 'PLAT-001 AC-1'",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "Document 1 and the committed comparator artifact retain the exact frozen token.",
      "verify": "PLATFORM_IT=1 DATABASE_URL=\"${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}\" pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t 'PLAT-001 AC-2'",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "The live database contains 17 documents and exactly two `share-e2e` tokens.",
      "verify": "PLATFORM_IT=1 DATABASE_URL=\"${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}\" pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t 'PLAT-001 AC-3'",
      "maps_to_ac": "AC-3"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "primary": false,
      "description": "Two reset seeds produce the same token matrix and nonempty fingerprint.",
      "verify": "PLATFORM_IT=1 DATABASE_URL=\"${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}\" pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t 'PLAT-001 AC-4'",
      "maps_to_ac": "AC-4"
    }
  ]
}
-->

</details>
