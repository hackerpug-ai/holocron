# Task FUL-INFRA-012: Build isolated real-service fixtures and the Sprint 04 harness lane

> Sprint: [Sprint 04](./SPRINT.md)
> Status: ✅ Completed
> Commit: 17326eb32d687c04c55841395685dabc561634ea
> Type: INFRA
> Priority: P1
> Points: 5
> Assignee: devops-engineer
> Reviewer: mastra-reviewer
> Proposed By: devops-engineer
> Remediated By: devops-engineer
> TDD Mode: skipped
> RED_GREEN_REQUIRED: no

## What this does

Implement the dedicated Sprint 04 harness and reusable real CLI, isolated Postgres and exclusive router-lifecycle fixtures consumed by all later tasks.

## Why

A/B capture and rollback must be reproducible without shared-database resets, stale global binaries or competing router writers.

## How to verify

- `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 harness lane resolves without React Native setup"` — Vitest resolves the owned lane, loads no React Native setup, and exits 0.
- `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 real fulcrum substrate JSON is live"` — the output reports the current ready nodes and role/model identities from the live service.
- `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 manifest resolve returns router metadata"` — The real command returns configured role=divergent metadata and its actual health observation, without claiming these fields identify a served completion.
- `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 missing service fails closed"` — the command exits non-zero and reports a real connection failure instead of a green fallback.
- `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 isolated Postgres lifecycle is real"` — The fixture observes real migrated tables and its own database name, then removes only that recorded database while a separate observer database remains unchanged.
- `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 router fixture restores its owned baseline"` — The new receipt belongs to the actual restarted router, HTTP readiness succeeds, baseline rendered bytes are restored, and a competing lease is refused before mutation.

## Scope

- tests/harness/fulcrum-vitest.config.ts
- tests/harness/fulcrum-fixtures.ts
- tests/sprint-04/harness.test.ts

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

## Background

```json
{
  "problem": "The root test configuration loads React Native setup, and later binding proofs need isolated real database state plus one owned router lifecycle fixture.",
  "why": "A/B capture and rollback must be reproducible without shared-database resets, stale global binaries or competing router writers.",
  "current": "The substrate and manifest CLIs are available, but the dedicated sprint lane and required isolated fixtures are absent. Managed fleet run state is shared per node even when --config points to scratch JSON.",
  "desired": "A dedicated Vitest lane exposes assigned-worktree CLI execution, isolated real Postgres lifecycle, fresh metadata probes and a shared exclusive managed-router A/B/restore helper."
}
```

## Specification

Implement the dedicated Sprint 04 harness and reusable real CLI, isolated Postgres and exclusive router-lifecycle fixtures consumed by all later tasks.

The harness selects only the owned lane, creates/migrates/disposes only its own database, probes actual services, and can restart/restore the matched managed router without touching unrelated actors.

## Critical constraints

- MUST invoke the assigned worktree absolute ./bin/holo through argv arrays and explicit test-owned database context; never a global holo installation.
- MUST use real PostgreSQL and its real migration runner; never reset/drop/truncate a shared database or seed product outcome rows.
- MUST treat manifest:resolve as configuration plus health metadata only. Actual served completion identity requires later response headers and /model/info correlation.
- MUST serialize all router operations through an exclusive resource lease, compare ownership before every mutation, and restore in finally; scratch config paths do not isolate fleet run receipts.
- NEVER edit models repository source, restart inference backends, alter network settings, fake command responses or return expected snapshots as live observations.
- STRICTLY keep all new tests under tests/sprint-04 and helpers/config under tests/harness; preserve root React Native setup and previous sprint lanes.

## Acceptance criteria

### AC-1: Harness lane resolves without React Native setup [PRIMARY]

GIVEN: the current repo root, the dedicated harness config path, and the owned Sprint 04 test file.

WHEN: the harness runs pnpm vitest against tests/harness/fulcrum-vitest.config.ts and selects the AC-1 test function in tests/sprint-04/harness.test.ts.

THEN: Vitest resolves the owned lane, loads no React Native setup, and exits 0.

TDD_STATE: none

PRIMARY: `true`

TEST_FILE: `tests/sprint-04/harness.test.ts`

TEST_FUNCTION: `FUL-INFRA-012 harness lane resolves without React Native setup`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 harness lane resolves without React Native setup"`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real Vitest runner and local filesystem`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-binding-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-INFRA-012-1",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-1",
  "primary": true,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real Vitest runner and filesystem",
  "negative_control": {
    "would_fail_if": [
      "the dedicated config falls back to a static success stub instead of selecting tests/sprint-04/harness.test.ts",
      "the dedicated config imports tests/setup/react-native.ts",
      "the file is missing or empty",
      "The helper returns static expected output instead of executing the real command."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "repo_root_vitest_state",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Run pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t \"FUL-INFRA-012 harness lane resolves without React Native setup\".",
          "Capture the loaded config path and imported setup list from stdout."
        ]
      },
      "end_state": {
        "must_observe": [
          "loaded config path: `tests/harness/fulcrum-vitest.config.ts`",
          "loaded setup count: 0",
          "test collection count: 1",
          "`tests/setup/react-native.ts` absent from the import trace"
        ],
        "must_not_observe": [
          "0 tests collected",
          "RN setup import trace",
          "status:success without config proof",
          "An empty `{}` result or unchanged start state without the actual probe result."
        ]
      }
    }
  ]
}
```

### AC-2: Real Fulcrum substrate JSON is live

GIVEN: the current live Fulcrum router and the read-only substrate snapshot.

WHEN: the harness runs the real ./bin/holo fulcrum:substrate-check --json probe through tests/sprint-04/harness.test.ts.

THEN: the output reports the current ready nodes and role/model identities from the live service.

TDD_STATE: none

PRIMARY: `false`

TEST_FILE: `tests/sprint-04/harness.test.ts`

TEST_FUNCTION: `FUL-INFRA-012 real fulcrum substrate JSON is live`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 real fulcrum substrate JSON is live"`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real Holocron CLI and live Fulcrum router`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-binding-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-INFRA-012-2",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-2",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real Holocron CLI and live Fulcrum router",
  "negative_control": {
    "would_fail_if": [
      "the command reads canned JSON instead of the live router",
      "the command talks to a disconnected or mocked router",
      "nodes_ready is anything other than 2 on the current live snapshot",
      "The helper returns static expected output instead of executing the real command."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "live_fulcrum_snapshot",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Run ./bin/holo fulcrum:substrate-check --json.",
          "Capture the JSON payload and the role/model identities reported by the live service."
        ]
      },
      "end_state": {
        "must_observe": [
          "`nodes_ready=2`",
          "`roles_per_node=3`",
          "divergent=Qwen3.8-27B-8bit, convergent=Muse-Glimmer-30B-4bit, embed=Qwen3-Embedding-0.6B-4bit-DWQ"
        ],
        "must_not_observe": [
          "nodes_ready=0",
          "roles_per_node=0",
          "stubbed success JSON",
          "An empty `{}` result or unchanged start state without the actual probe result."
        ]
      }
    }
  ]
}
```

### AC-3: Helper CLI returns live role metadata

GIVEN: The current configured fleet role and an actual health observation are available through manifest:resolve.

WHEN: the harness runs ./bin/holo manifest:resolve divergent through the owned test function.

THEN: The real command returns configured role=divergent metadata and its actual health observation, without claiming these fields identify a served completion.

TDD_STATE: none

PRIMARY: `false`

TEST_FILE: `tests/sprint-04/harness.test.ts`

TEST_FUNCTION: `FUL-INFRA-012 manifest resolve returns router metadata`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 manifest resolve returns router metadata"`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real Holocron CLI and manifest resolver`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-binding-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-INFRA-012-3",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-3",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real Holocron CLI and manifest resolver",
  "negative_control": {
    "would_fail_if": [
      "manifest:resolve returns null, empty, or a static placeholder",
      "the resolved record does not contain role=divergent and endpoint=http://127.0.0.1:4545",
      "the helper bypasses the router-backed resolution path",
      "The helper returns static expected output instead of executing the real command."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "real_manifest_resolution",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Run ./bin/holo manifest:resolve divergent.",
          "Capture the resolved model identity and endpoint from stdout."
        ]
      },
      "end_state": {
        "must_observe": [
          "The actual JSON has `role=divergent`, `provider=fleet`, nonempty `endpoint`, `litellmModelId`, `modelRevision`, and explicit boolean `healthy`/`allowEscape` values.",
          "The fixture records provenance as `configuration_and_health`, separately from later response-backed completion identity."
        ],
        "must_not_observe": [
          "placeholder",
          "null",
          "cached stub output",
          "An empty `{}` result or unchanged start state without the actual probe result.",
          "Configured `modelRevision` represented as proof of the actual served model."
        ]
      }
    }
  ]
}
```

### AC-4: Missing service fails closed

GIVEN: an unused local endpoint and the owned harness config.

WHEN: the harness runs the real substrate check against http://127.0.0.1:9.

THEN: the command exits non-zero and reports a real connection failure instead of a green fallback.

TDD_STATE: none

PRIMARY: `false`

TEST_FILE: `tests/sprint-04/harness.test.ts`

TEST_FUNCTION: `FUL-INFRA-012 missing service fails closed`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 missing service fails closed"`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real Holocron CLI against an absent local endpoint`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-binding-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-INFRA-012-4",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-4",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real Holocron CLI against an absent endpoint",
  "negative_control": {
    "would_fail_if": [
      "the command exits 0 against http://127.0.0.1:9",
      "the harness converts a connection refusal into a passing result",
      "the output contains a stubbed success line instead of an error",
      "The helper returns static expected output instead of executing the real command."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "missing_service_probe",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Run ./bin/holo fulcrum:substrate-check --endpoint http://127.0.0.1:9 --json.",
          "Capture the non-zero exit and the connection error text."
        ]
      },
      "end_state": {
        "must_observe": [
          "`mode=endpoint`",
          "`ready=false`",
          "`nodes_ready=0`",
          "`nodes[0].reachable=false`",
          "`FULCRUM_SUBSTRATE_UNREACHABLE`",
          "`exit=1`"
        ],
        "must_not_observe": [
          "exit=0",
          "status:success",
          "placeholder JSON",
          "An empty `{}` result or unchanged start state without the actual probe result."
        ]
      }
    }
  ]
}
```

### AC-5: Isolated PostgreSQL lifecycle creates real schema and cleans only its database

GIVEN: A real local PostgreSQL server is available and no database exists for this fixture ownership token.

WHEN: The helper creates a unique database, applies real worktree migrations, runs a real command on it and disposes its owned context.

THEN: The fixture observes real migrated tables and its own database name, then removes only that recorded database while a separate observer database remains unchanged.

TDD_STATE: none

PRIMARY: `false`

TEST_FILE: `tests/sprint-04/harness.test.ts`

TEST_FUNCTION: `FUL-INFRA-012 isolated Postgres lifecycle is real`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 isolated Postgres lifecycle is real"`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-binding-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-INFRA-012-5",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-5",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem",
  "cases": [
    {
      "start_ref": "isolated_postgres",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Call createFulcrumTestContext and query current_database(), actual migration rows and sources/mission_runs/candidates tables through its real SQL connection.",
          "Invoke the absolute worktree ./bin/holo using runHolo with its isolated URL; close child handles and dispose the context; read pg_database from the admin connection."
        ]
      },
      "end_state": {
        "must_observe": [
          "`current_database()` equals the unique recorded `holocron_fulcrum_s04_` name and real migration row count is greater than `0`.",
          "Actual tables include `sources`, `mission_runs`, and `candidates`; no fake connection or in-memory replacement is used.",
          "After dispose, the owned database count is `0`, while the observer database OID/name and a pre-read sentinel remain unchanged."
        ],
        "must_not_observe": [
          "A shared holocron_nonprod reset, missing real migration rows, or deletion of an unowned database.",
          "An empty `{}` response or unchanged start state with none of the concrete asserted values."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The database setup is a no-op or cleanup targets a shared name.",
      "The required operation is omitted, replaced by a no-op or disconnected dependency, or returns a static constant."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-6: Managed router fixture owns and restores its restart window

GIVEN: The matched live router baseline has a private snapshot and a valid exclusive lease.

WHEN: The helper performs a supported baseline-to-baseline stop/start and finally restores the preserved baseline.

THEN: The new receipt belongs to the actual restarted router, HTTP readiness succeeds, baseline rendered bytes are restored, and a competing lease is refused before mutation.

TDD_STATE: none

PRIMARY: `false`

TEST_FILE: `tests/sprint-04/harness.test.ts`

TEST_FUNCTION: `FUL-INFRA-012 router fixture restores its owned baseline`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 router fixture restores its owned baseline"`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-binding-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-INFRA-012-6",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-6",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem",
  "cases": [
    {
      "start_ref": "managed_router_baseline",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Acquire withExclusiveRouterBinding; record baseline receipt/PID/start identity and rendered YAML hash.",
          "Activate baseline through real fleet stop/start --only router --config A.json; attempt a second lease from a different owned child process and require refusal; exit the callback and independently inspect final router/config state."
        ]
      },
      "end_state": {
        "must_observe": [
          "Actual `GET /v1/models` succeeds with nonempty expected model inventory after activation and restoration.",
          "The active receipt PID/start identity matches the real listener, and `restored.renderedConfigSha256 = baseline.renderedConfigSha256`.",
          "The second lease returns literal `FULCRUM_ROUTER_BUSY` with `0` process/config mutations; final lease ownership is released only after restoration proof."
        ],
        "must_not_observe": [
          "A static ready response, overwritten foreign receipt, same-port unowned process adoption or lease release before restore verification.",
          "An empty `{}` response or unchanged start state with none of the concrete asserted values."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "Scratch config paths are incorrectly treated as separate router run directories.",
      "The fixture restarts a backend or omits finally restoration.",
      "The required operation is omitted, replaced by a no-op or disconnected dependency, or returns a static constant."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

## Test criteria

| ID | Boolean criterion | Maps to | Verify |
|---|---|---|---|
| TC-1 | The owned harness config is selected and the React Native setup is not loaded. | AC-1 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 harness lane resolves without React Native setup"` |
| TC-2 | fulcrum:substrate-check returns the live ready-node count and the current role/model metadata. | AC-2 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 real fulcrum substrate JSON is live"` |
| TC-3 | The real command returns configured role=divergent metadata and its actual health observation, without claiming these fields identify a served completion. | AC-3 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 manifest resolve returns router metadata"` |
| TC-4 | A missing endpoint makes the real CLI fail closed with a non-zero exit. | AC-4 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 missing service fails closed"` |
| TC-5 | The fixture observes real migrated tables and its own database name, then removes only that recorded database while a separate observer database remains unchanged. | AC-5 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 isolated Postgres lifecycle is real"` |
| TC-6 | The new receipt belongs to the actual restarted router, HTTP readiness succeeds, baseline rendered bytes are restored, and a competing lease is refused before mutation. | AC-6 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 router fixture restores its owned baseline"` |

## Fixtures

```json
{
  "repo_root_vitest_state": {
    "description": "Current Holocron repo root before the Sprint 04 harness lands: root Vitest workspace is present, but no tests/sprint-04 lane exists and the root config still loads tests/setup/react-native.ts.",
    "seed_method": "cli",
    "records": [
      "vitest.workspace.ts includes existing lanes but no tests/sprint-04/*",
      "vitest.config.ts imports tests/setup/react-native.ts",
      "tests/harness/fulcrum-vitest.config.ts does not yet exist"
    ]
  },
  "live_fulcrum_snapshot": {
    "description": "Read-only live Fulcrum snapshot from ./bin/holo fulcrum:substrate-check --json: two ready nodes, three roles per node, and current real model names.",
    "seed_method": "cli",
    "records": [
      "nodes_ready=2",
      "roles_per_node=3",
      "divergent=Qwen3.8-27B-8bit",
      "convergent=Muse-Glimmer-30B-4bit",
      "embed=Qwen3-Embedding-0.6B-4bit-DWQ"
    ]
  },
  "real_manifest_resolution": {
    "description": "The existing manifest command returns configured role metadata and a health observation; it does not prove which model served a completion.",
    "seed_method": "cli",
    "records": [
      "Invoke the worktree absolute `./bin/holo manifest:resolve divergent`; parse actual stdout and preserve role, endpoint, provider, litellmModelId, modelRevision, healthy and allowEscape.",
      "The planning snapshot had litellmModelId=implementer and configured modelRevision=Qwen3.6-35B-A3B-MLX-8bit while substrate inventory differed. Treat these as observed configuration data, never actual model completion identity."
    ]
  },
  "missing_service_probe": {
    "description": "Unused local endpoint for fail-closed probing.",
    "seed_method": "cli",
    "records": [
      "http://127.0.0.1:9",
      "connection refused is the expected real failure mode"
    ]
  },
  "shared_fixture_contract": {
    "description": "Fresh service observations and owned lifecycle handles generated by the actual fixture module.",
    "seed_method": "cli",
    "records": [
      "createFulcrumTestContext invokes the worktree ./bin/holo and creates one real isolated migrated database.",
      "withExclusiveRouterBinding snapshots the actual managed router and exclusively owns its temporary activation/restore window. No helper returns a canned service result."
    ]
  },
  "isolated_postgres": {
    "description": "Real local PostgreSQL admin capability and an empty uniquely named test-owned database; no shared database mutation.",
    "seed_method": "cli",
    "records": [
      "Resolve the existing operator database credentials without printing them; create database holocron_fulcrum_s04_<nonce> with an ownership token stored in the private fixture receipt.",
      "Invoke the worktree real migration runner with only the newly created database URL; seed no claims, attempts, gate results or model telemetry."
    ]
  },
  "managed_router_baseline": {
    "description": "The actual configured router has a reconciled fleet receipt, PID/start identity, config/render hashes and no competing test lease.",
    "seed_method": "cli",
    "records": [
      "Read the active fleet document, actual managed receipt under ~/.fleet/.run/<node_id> and actual listener argv. Reject an unowned/mismatched listener before mutation.",
      "Use the exact verified fleet/bin/fleet lifecycle and scratch JSON digest record workflow described in boundary_contracts. No inference completion is required for the harness-only baseline restart proof; later callers own completion identity proof."
    ]
  }
}
```

## Reading list

- vitest.config.ts:1-48 — Root Vitest composition and the current setup import to avoid in the dedicated lane.
- vitest.workspace.ts:40-120 — Current project lanes; shows that tests/sprint-04 is not yet owned.
- packages/platform/src/cli/holo.ts:2629-2660, 7640-7697 — Real CLI surfaces already available: manifest:resolve, fleet:bind-check, fleet:backend-check, fulcrum:substrate-check.
- packages/platform/src/cli/commands/fulcrum-substrate-check.ts:1-160 — Current substrate readiness probe and the real endpoint/options it already supports.
- packages/platform/deploy/fleet/omlx-bind.sh:1-256 — Current node-side reload and restore workflow that later proof work will reference.

## Guardrails

WRITE-ALLOWED:

- tests/harness/fulcrum-vitest.config.ts
- tests/harness/fulcrum-fixtures.ts
- tests/sprint-04/harness.test.ts

WRITE-PROHIBITED:

- packages/platform/** — runtime and CLI implementation are out of scope for this task
- ~/models/** — do not modify the fleet repo from Holocron
- tests/sprint-04/role-swap.test.ts — reserved for the later role-swap task
- tests/setup/react-native.ts — do not alter shared RN setup to make the lane pass
- vitest.workspace.ts and vitest.config.ts — this task owns a dedicated harness file instead

Additional operational boundaries:

```json
{
  "operational_write_allowed": [
    "One uniquely named test-owned PostgreSQL database and its ownership receipt; no shared database reset.",
    "Private harness artifact/lease/scratch configuration files.",
    "The matched managed router run directory and process lifecycle via fleet stop/start --only router; compare ownership before mutation and finally restore.",
    "One authoritative shared router lease at ~/.cache/holocron-test-locks/fleet-router-<node_id>-<port>.lock; compare ownership token before release and never overwrite a live foreign owner."
  ]
}
```

Supersedes existing tests:

```json
[]
```

## Code pattern and design

```json
{
  "references": [
    "vitest.config.ts",
    "vitest.workspace.ts",
    "packages/platform/src/db/migrate.ts",
    "packages/platform/src/cli/holo.ts",
    "/Users/justinrich/models/fleet/launch/node.py:130-210",
    "/Users/justinrich/models/fleet/launch/state.py:25-38"
  ],
  "pattern": "A dedicated config composes real isolated database/CLI fixtures and one shared compare-and-restore router lifecycle helper.",
  "pattern_source": "packages/platform/src/db/migrate.ts; /Users/justinrich/models/fleet/launch/node.py:_start_router_component; fleet/launch/state.py:run_directory",
  "anti_pattern": "Root RN setup, canned expected snapshots, a global holo binary, shared database resets, direct runtime YAML edits, or start-only alias readiness used as a rebind proof.",
  "implementation_steps": [
    "Keep the config dedicated to tests/harness and the new sprint lane, without importing React Native setup.",
    "Implement createFulcrumTestContext with real database create/migrate/readback/owned teardown and a subprocess helper pinned to the assigned worktree binary.",
    "Implement fresh read-only substrate and manifest probes; label manifest results configuration_and_health and never fabricate served identity.",
    "Implement withExclusiveRouterBinding exactly as the shared boundary contract: exclusive resource lease, reconciled receipt/PID/config, private scratch A/B JSON, real digest record and stop/start, compare-and-swap checks and finally restore.",
    "Add the six real harness cases; output records are diagnostic evidence only and may never be replayed as service responses."
  ]
}
```

## Agent instructions

Run every exact verification gate against the real dependencies and retain its captured evidence. This task does not require the RED/GREEN ceremony; its integration evidence remains required. Never substitute mocks, injected product results, runtime skips, or successful no-ops for the required dependency.

## Orchestrator verification protocol

Independently run the task-local verification gates and inspect their captured product results. Run the governed surface and cold-boot checks on the actual tests. Require exact flow ownership and matching human and machine proof fields. After integration, replay the named journey. Planning validation alone does not prove implemented behavior.

## Agent assignment

Implementer: devops-engineer. Infra-only harness work. It adds a dedicated Vitest config, shared fixtures, and a real-process test file so later role-swap proof can run against real CLI output without touching Holocron runtime logic or the models repo.

Reviewer: mastra-reviewer.

## Evidence gates

- Harness lane resolves without React Native setup: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 harness lane resolves without React Native setup"` — Vitest resolves the owned lane, loads no React Native setup, and exits 0.
- Real Fulcrum substrate JSON is live: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 real fulcrum substrate JSON is live"` — the output reports the current ready nodes and role/model identities from the live service.
- Helper CLI returns live role metadata: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 manifest resolve returns router metadata"` — The real command returns configured role=divergent metadata and its actual health observation, without claiming these fields identify a served completion.
- Missing service fails closed: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 missing service fails closed"` — the command exits non-zero and reports a real connection failure instead of a green fallback.
- Isolated PostgreSQL lifecycle creates real schema and cleans only its database: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 isolated Postgres lifecycle is real"` — The fixture observes real migrated tables and its own database name, then removes only that recorded database while a separate observer database remains unchanged.
- Managed router fixture owns and restores its restart window: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 router fixture restores its owned baseline"` — The new receipt belongs to the actual restarted router, HTTP readiness succeeds, baseline rendered bytes are restored, and a competing lease is refused before mutation.

## Review criteria

- Every AC and TC has real captured proof from its named command.
- The test fails when the product behavior is absent; no fabricated outputs or skipped dependencies.
- Only declared files changed; all applicable hooks pass.

## Coding standards

- AGENTS.md
- vitest.config.ts
- vitest.workspace.ts

## Dependencies

```json
{
  "depends_on": [],
  "blocks": [
    "FUL-PLAT-028",
    "FUL-PLAT-025",
    "FUL-PLAT-026",
    "FUL-PLAT-022",
    "FUL-PLAT-023",
    "FUL-PLAT-024",
    "FUL-PLAT-027",
    "FUL-INFRA-013"
  ]
}
```

## Capability coverage

```json
{
  "touches_capabilities": [
    "CAP-INFER-01"
  ],
  "provides": [
    "dedicated Sprint 04 Vitest lane",
    "createFulcrumTestContext",
    "worktree-bound runHolo",
    "real isolated PostgreSQL lifecycle",
    "withExclusiveRouterBinding",
    "fresh read-only fleet/config probes"
  ],
  "consumes": [
    "vitest.config.ts",
    "vitest.workspace.ts",
    "packages/platform/src/cli/holo.ts",
    "packages/platform/src/cli/commands/fulcrum-substrate-check.ts",
    "packages/platform/deploy/fleet/omlx-bind.sh"
  ],
  "boundary_contracts": [
    "FUL-INFRA-012 owns createFulcrumTestContext() -> {worktreeRoot,binHolo,artifactRoot,databaseUrl,runHolo(argv),sql,dispose}. Resolve binHolo to the assigned worktree absolute ./bin/holo. Run it with an argv array, explicit isolated database environment and private output cwd; never execute a globally installed holo or repurpose HOME/CODEX_HOME. Never print credential-bearing environment values.",
    "createFulcrumTestContext creates a uniquely named real PostgreSQL database holocron_fulcrum_s04_<nonce> through the configured real local admin connection, applies the real migration runner from this worktree, verifies tables/grants, and tears down only its exact recorded database after closing its owned CLI processes/connections. Reject production/shared/nonprod names and unknown ownership tokens. No shared-database reset, mock database, synthetic outcome seeding or cache fallback. If database creation/migrations cannot run, report the concrete failure.",
    "FUL-INFRA-012 also owns withExclusiveRouterBinding({artifactRoot}, callback) in tests/harness/fulcrum-fixtures.ts. It exposes {baselineConfigPath,alternateConfigPath,originalRuntimeSnapshot,activateBaseline,activateAlternate,restore,receipts}. This is a real operator-lifecycle fixture; the helper cannot invent capture/model outcomes. All users share this one implementation and serialize the router resource.",
    "Router preflight reads the effective fleet JSON, installed fleet CLI and managed router receipt; matches the live PID start identity, port, executable argv and rendered YAML to the declared router. fleet/launch/state.py:run_directory is HOME/.fleet/.run/<node_id> even for scratch --config, so scratch JSON is not process isolation. If live state cannot be reconciled or another run owns the lease, fail before stopping anything; do not adopt a foreign listener.",
    "Acquire an atomic exclusive lease at the shared absolute user-cache path ~/.cache/holocron-test-locks/fleet-router-<node_id>-<port>.lock, identical across worktrees and artifact roots, with PID/start-time/token and compared receipt/config hashes. Store diagnostic copies in each artifact root, but never put the authoritative lease in a per-test directory. A live owner is FULCRUM_ROUTER_BUSY; ambiguous/stale ownership requires fail-closed reconciliation before any process mutation. Snapshot original JSON and rendered YAML bytes/permissions privately at mode 0600, source/config Git SHA and hash, listener identity and model-info/health responses. Source JSON remains untouched. Prepare A.json and B.json in the private scratch directory; B changes only fleet.roles.divergent.weights and fleet.roles.convergent.weights as needed to exchange the two already served distinct research models, plus the computed fleet_digest. Keep embed, backends, node_set, ports and other roles unchanged.",
    "Validate both scratch JSON documents with the real fleet loader/render path and execute `/Users/justinrich/models/fleet/bin/fleet digest --config` A.json `--record`, then the same for B.json. Do not publish peer digests or edit models repository source/config. Validate each changed weight is hosted by the configured inference nodes and preserve actual ASSAY/CHALLENGE distinctness; no model download/provisioning or backend restart.",
    "For each activation, compare live ownership receipt/PID/start-time/current rendered YAML hash to the latest owned snapshot; call the real `/Users/justinrich/models/fleet/bin/fleet stop --only router --config` the currently active valid scratch config, await owned listener exit, then `fleet start --only router --config` the chosen A/B scratch config. Save the new receipt and actual HTTP readiness. node.py materializes YAML on start and may report already-running if aliases are unchanged, so start alone is not reload proof. Direct editing ~/llm-router/config.yaml and start-omlx-node.sh are not this workflow.",
    "finally restoration is mandatory after success, assertion failure, rejected product input or provider failure: compare current owned receipt/PID/YAML hash, stop only the owned active router, then restart from the preserved original config. Verify exact baseline rendered config bytes/hash and mode, original endpoint/role inventory and a real restored completion through the product capture path when the caller requires model identity. Do not copy an old PID receipt over a new process. If another actor changed the receipt/config, fail with FULCRUM_ROUTER_OWNERSHIP_CHANGED and preserve that foreign state; report restoration incomplete rather than clobbering it or claiming success.",
    "Operational writes are restricted to the private A/B JSON/evidence/lease files and the one matched managed router run directory/receipt/log/YAML via the supported fleet CLI, for the duration of the exclusive lease. Never change Wi-Fi, network interfaces, Tailscale settings, model backend processes, canonical models source, primary Holocron source, or unrelated process trees. The logical fixture cannot be considered complete until the baseline was independently re-observed."
  ]
}
```

## Notes

```json
[
  "Five points includes real DB lifecycle and shared managed-router fixture ownership; this removes a circular fixture dependency between 027 brief tests and the later 013 operator proof.",
  "omlx-bind.sh manages backend/model provisioning and is not a router reload or restore surface. The current canonical helper uses fleet/bin/fleet and actual managed receipts."
]
```

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-INFRA-012",
  "tdd_mode": "skipped",
  "verification_policy": {
    "requires_tests": false,
    "requires_red_evidence": false,
    "requires_seeded_evidence": true
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "description": "GIVEN the current repo root, the dedicated harness config path, and the owned Sprint 04 test file. WHEN the harness runs pnpm vitest against tests/harness/fulcrum-vitest.config.ts and selects the AC-1 test function in tests/sprint-04/harness.test.ts. THEN Vitest resolves the owned lane, loads no React Native setup, and exits 0.",
      "maps_to_ac": null,
      "primary": true,
      "test_file": "tests/sprint-04/harness.test.ts",
      "test_function": "FUL-INFRA-012 harness lane resolves without React Native setup",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t \"FUL-INFRA-012 harness lane resolves without React Native setup\"",
      "test_tier": "integration",
      "verification_service": "real Vitest runner and local filesystem",
      "surface_policy": ".spec/e2e-policy/fulcrum-binding-surface.json",
      "scenario": {
        "id": "SC-FUL-INFRA-012-1",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-1",
        "primary": true,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real Vitest runner and filesystem",
        "negative_control": {
          "would_fail_if": [
            "the dedicated config falls back to a static success stub instead of selecting tests/sprint-04/harness.test.ts",
            "the dedicated config imports tests/setup/react-native.ts",
            "the file is missing or empty",
            "The helper returns static expected output instead of executing the real command."
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "repo_root_vitest_state",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Run pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t \"FUL-INFRA-012 harness lane resolves without React Native setup\".",
                "Capture the loaded config path and imported setup list from stdout."
              ]
            },
            "end_state": {
              "must_observe": [
                "loaded config path: `tests/harness/fulcrum-vitest.config.ts`",
                "loaded setup count: 0",
                "test collection count: 1",
                "`tests/setup/react-native.ts` absent from the import trace"
              ],
              "must_not_observe": [
                "0 tests collected",
                "RN setup import trace",
                "status:success without config proof",
                "An empty `{}` result or unchanged start state without the actual probe result."
              ]
            }
          }
        ]
      },
      "satisfied": null,
      "evidence": null,
      "remediation": null,
      "last_evaluated_cycle": null,
      "last_evaluated_commit": null
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "description": "GIVEN the current live Fulcrum router and the read-only substrate snapshot. WHEN the harness runs the real ./bin/holo fulcrum:substrate-check --json probe through tests/sprint-04/harness.test.ts. THEN the output reports the current ready nodes and role/model identities from the live service.",
      "maps_to_ac": null,
      "primary": false,
      "test_file": "tests/sprint-04/harness.test.ts",
      "test_function": "FUL-INFRA-012 real fulcrum substrate JSON is live",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t \"FUL-INFRA-012 real fulcrum substrate JSON is live\"",
      "test_tier": "integration",
      "verification_service": "real Holocron CLI and live Fulcrum router",
      "surface_policy": ".spec/e2e-policy/fulcrum-binding-surface.json",
      "scenario": {
        "id": "SC-FUL-INFRA-012-2",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-2",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real Holocron CLI and live Fulcrum router",
        "negative_control": {
          "would_fail_if": [
            "the command reads canned JSON instead of the live router",
            "the command talks to a disconnected or mocked router",
            "nodes_ready is anything other than 2 on the current live snapshot",
            "The helper returns static expected output instead of executing the real command."
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "live_fulcrum_snapshot",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Run ./bin/holo fulcrum:substrate-check --json.",
                "Capture the JSON payload and the role/model identities reported by the live service."
              ]
            },
            "end_state": {
              "must_observe": [
                "`nodes_ready=2`",
                "`roles_per_node=3`",
                "divergent=Qwen3.8-27B-8bit, convergent=Muse-Glimmer-30B-4bit, embed=Qwen3-Embedding-0.6B-4bit-DWQ"
              ],
              "must_not_observe": [
                "nodes_ready=0",
                "roles_per_node=0",
                "stubbed success JSON",
                "An empty `{}` result or unchanged start state without the actual probe result."
              ]
            }
          }
        ]
      },
      "satisfied": null,
      "evidence": null,
      "remediation": null,
      "last_evaluated_cycle": null,
      "last_evaluated_commit": null
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "description": "GIVEN The current configured fleet role and an actual health observation are available through manifest:resolve. WHEN the harness runs ./bin/holo manifest:resolve divergent through the owned test function. THEN The real command returns configured role=divergent metadata and its actual health observation, without claiming these fields identify a served completion.",
      "maps_to_ac": null,
      "primary": false,
      "test_file": "tests/sprint-04/harness.test.ts",
      "test_function": "FUL-INFRA-012 manifest resolve returns router metadata",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t \"FUL-INFRA-012 manifest resolve returns router metadata\"",
      "test_tier": "integration",
      "verification_service": "real Holocron CLI and manifest resolver",
      "surface_policy": ".spec/e2e-policy/fulcrum-binding-surface.json",
      "scenario": {
        "id": "SC-FUL-INFRA-012-3",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-3",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real Holocron CLI and manifest resolver",
        "negative_control": {
          "would_fail_if": [
            "manifest:resolve returns null, empty, or a static placeholder",
            "the resolved record does not contain role=divergent and endpoint=http://127.0.0.1:4545",
            "the helper bypasses the router-backed resolution path",
            "The helper returns static expected output instead of executing the real command."
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "real_manifest_resolution",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Run ./bin/holo manifest:resolve divergent.",
                "Capture the resolved model identity and endpoint from stdout."
              ]
            },
            "end_state": {
              "must_observe": [
                "The actual JSON has `role=divergent`, `provider=fleet`, nonempty `endpoint`, `litellmModelId`, `modelRevision`, and explicit boolean `healthy`/`allowEscape` values.",
                "The fixture records provenance as `configuration_and_health`, separately from later response-backed completion identity."
              ],
              "must_not_observe": [
                "placeholder",
                "null",
                "cached stub output",
                "An empty `{}` result or unchanged start state without the actual probe result.",
                "Configured `modelRevision` represented as proof of the actual served model."
              ]
            }
          }
        ]
      },
      "satisfied": null,
      "evidence": null,
      "remediation": null,
      "last_evaluated_cycle": null,
      "last_evaluated_commit": null
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "description": "GIVEN an unused local endpoint and the owned harness config. WHEN the harness runs the real substrate check against http://127.0.0.1:9. THEN the command exits non-zero and reports a real connection failure instead of a green fallback.",
      "maps_to_ac": null,
      "primary": false,
      "test_file": "tests/sprint-04/harness.test.ts",
      "test_function": "FUL-INFRA-012 missing service fails closed",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t \"FUL-INFRA-012 missing service fails closed\"",
      "test_tier": "integration",
      "verification_service": "real Holocron CLI against an absent local endpoint",
      "surface_policy": ".spec/e2e-policy/fulcrum-binding-surface.json",
      "scenario": {
        "id": "SC-FUL-INFRA-012-4",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-4",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real Holocron CLI against an absent endpoint",
        "negative_control": {
          "would_fail_if": [
            "the command exits 0 against http://127.0.0.1:9",
            "the harness converts a connection refusal into a passing result",
            "the output contains a stubbed success line instead of an error",
            "The helper returns static expected output instead of executing the real command."
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "missing_service_probe",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Run ./bin/holo fulcrum:substrate-check --endpoint http://127.0.0.1:9 --json.",
                "Capture the non-zero exit and the connection error text."
              ]
            },
            "end_state": {
              "must_observe": [
                "`mode=endpoint`",
                "`ready=false`",
                "`nodes_ready=0`",
                "`nodes[0].reachable=false`",
                "`FULCRUM_SUBSTRATE_UNREACHABLE`",
                "`exit=1`"
              ],
              "must_not_observe": [
                "exit=0",
                "status:success",
                "placeholder JSON",
                "An empty `{}` result or unchanged start state without the actual probe result."
              ]
            }
          }
        ]
      },
      "satisfied": null,
      "evidence": null,
      "remediation": null,
      "last_evaluated_cycle": null,
      "last_evaluated_commit": null
    },
    {
      "id": "AC-5",
      "type": "acceptance_criterion",
      "description": "GIVEN A real local PostgreSQL server is available and no database exists for this fixture ownership token. WHEN The helper creates a unique database, applies real worktree migrations, runs a real command on it and disposes its owned context. THEN The fixture observes real migrated tables and its own database name, then removes only that recorded database while a separate observer database remains unchanged.",
      "maps_to_ac": null,
      "primary": false,
      "test_file": "tests/sprint-04/harness.test.ts",
      "test_function": "FUL-INFRA-012 isolated Postgres lifecycle is real",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t \"FUL-INFRA-012 isolated Postgres lifecycle is real\"",
      "test_tier": "integration",
      "verification_service": "real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem",
      "surface_policy": ".spec/e2e-policy/fulcrum-binding-surface.json",
      "scenario": {
        "id": "SC-FUL-INFRA-012-5",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-5",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem",
        "cases": [
          {
            "start_ref": "isolated_postgres",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Call createFulcrumTestContext and query current_database(), actual migration rows and sources/mission_runs/candidates tables through its real SQL connection.",
                "Invoke the absolute worktree ./bin/holo using runHolo with its isolated URL; close child handles and dispose the context; read pg_database from the admin connection."
              ]
            },
            "end_state": {
              "must_observe": [
                "`current_database()` equals the unique recorded `holocron_fulcrum_s04_` name and real migration row count is greater than `0`.",
                "Actual tables include `sources`, `mission_runs`, and `candidates`; no fake connection or in-memory replacement is used.",
                "After dispose, the owned database count is `0`, while the observer database OID/name and a pre-read sentinel remain unchanged."
              ],
              "must_not_observe": [
                "A shared holocron_nonprod reset, missing real migration rows, or deletion of an unowned database.",
                "An empty `{}` response or unchanged start state with none of the concrete asserted values."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The database setup is a no-op or cleanup targets a shared name.",
            "The required operation is omitted, replaced by a no-op or disconnected dependency, or returns a static constant."
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        }
      },
      "satisfied": null,
      "evidence": null,
      "remediation": null,
      "last_evaluated_cycle": null,
      "last_evaluated_commit": null
    },
    {
      "id": "AC-6",
      "type": "acceptance_criterion",
      "description": "GIVEN The matched live router baseline has a private snapshot and a valid exclusive lease. WHEN The helper performs a supported baseline-to-baseline stop/start and finally restores the preserved baseline. THEN The new receipt belongs to the actual restarted router, HTTP readiness succeeds, baseline rendered bytes are restored, and a competing lease is refused before mutation.",
      "maps_to_ac": null,
      "primary": false,
      "test_file": "tests/sprint-04/harness.test.ts",
      "test_function": "FUL-INFRA-012 router fixture restores its owned baseline",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t \"FUL-INFRA-012 router fixture restores its owned baseline\"",
      "test_tier": "integration",
      "verification_service": "real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem",
      "surface_policy": ".spec/e2e-policy/fulcrum-binding-surface.json",
      "scenario": {
        "id": "SC-FUL-INFRA-012-6",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-6",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem",
        "cases": [
          {
            "start_ref": "managed_router_baseline",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Acquire withExclusiveRouterBinding; record baseline receipt/PID/start identity and rendered YAML hash.",
                "Activate baseline through real fleet stop/start --only router --config A.json; attempt a second lease from a different owned child process and require refusal; exit the callback and independently inspect final router/config state."
              ]
            },
            "end_state": {
              "must_observe": [
                "Actual `GET /v1/models` succeeds with nonempty expected model inventory after activation and restoration.",
                "The active receipt PID/start identity matches the real listener, and `restored.renderedConfigSha256 = baseline.renderedConfigSha256`.",
                "The second lease returns literal `FULCRUM_ROUTER_BUSY` with `0` process/config mutations; final lease ownership is released only after restoration proof."
              ],
              "must_not_observe": [
                "A static ready response, overwritten foreign receipt, same-port unowned process adoption or lease release before restore verification.",
                "An empty `{}` response or unchanged start state with none of the concrete asserted values."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "Scratch config paths are incorrectly treated as separate router run directories.",
            "The fixture restarts a backend or omits finally restoration.",
            "The required operation is omitted, replaced by a no-op or disconnected dependency, or returns a static constant."
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        }
      },
      "satisfied": null,
      "evidence": null,
      "remediation": null,
      "last_evaluated_cycle": null,
      "last_evaluated_commit": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The owned harness config is selected and the React Native setup is not loaded.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t \"FUL-INFRA-012 harness lane resolves without React Native setup\"",
      "maps_to_ac": "AC-1",
      "satisfied": null,
      "evidence": null,
      "remediation": null,
      "last_evaluated_cycle": null,
      "last_evaluated_commit": null
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "fulcrum:substrate-check returns the live ready-node count and the current role/model metadata.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t \"FUL-INFRA-012 real fulcrum substrate JSON is live\"",
      "maps_to_ac": "AC-2",
      "satisfied": null,
      "evidence": null,
      "remediation": null,
      "last_evaluated_cycle": null,
      "last_evaluated_commit": null
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "The real command returns configured role=divergent metadata and its actual health observation, without claiming these fields identify a served completion.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t \"FUL-INFRA-012 manifest resolve returns router metadata\"",
      "maps_to_ac": "AC-3",
      "satisfied": null,
      "evidence": null,
      "remediation": null,
      "last_evaluated_cycle": null,
      "last_evaluated_commit": null
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "A missing endpoint makes the real CLI fail closed with a non-zero exit.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t \"FUL-INFRA-012 missing service fails closed\"",
      "maps_to_ac": "AC-4",
      "satisfied": null,
      "evidence": null,
      "remediation": null,
      "last_evaluated_cycle": null,
      "last_evaluated_commit": null
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "The fixture observes real migrated tables and its own database name, then removes only that recorded database while a separate observer database remains unchanged.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t \"FUL-INFRA-012 isolated Postgres lifecycle is real\"",
      "maps_to_ac": "AC-5",
      "satisfied": null,
      "evidence": null,
      "remediation": null,
      "last_evaluated_cycle": null,
      "last_evaluated_commit": null
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "The new receipt belongs to the actual restarted router, HTTP readiness succeeds, baseline rendered bytes are restored, and a competing lease is refused before mutation.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t \"FUL-INFRA-012 router fixture restores its owned baseline\"",
      "maps_to_ac": "AC-6",
      "satisfied": null,
      "evidence": null,
      "remediation": null,
      "last_evaluated_cycle": null,
      "last_evaluated_commit": null
    }
  ],
  "fixtures": {
    "repo_root_vitest_state": {
      "description": "Current Holocron repo root before the Sprint 04 harness lands: root Vitest workspace is present, but no tests/sprint-04 lane exists and the root config still loads tests/setup/react-native.ts.",
      "seed_method": "cli",
      "records": [
        "vitest.workspace.ts includes existing lanes but no tests/sprint-04/*",
        "vitest.config.ts imports tests/setup/react-native.ts",
        "tests/harness/fulcrum-vitest.config.ts does not yet exist"
      ]
    },
    "live_fulcrum_snapshot": {
      "description": "Read-only live Fulcrum snapshot from ./bin/holo fulcrum:substrate-check --json: two ready nodes, three roles per node, and current real model names.",
      "seed_method": "cli",
      "records": [
        "nodes_ready=2",
        "roles_per_node=3",
        "divergent=Qwen3.8-27B-8bit",
        "convergent=Muse-Glimmer-30B-4bit",
        "embed=Qwen3-Embedding-0.6B-4bit-DWQ"
      ]
    },
    "real_manifest_resolution": {
      "description": "The existing manifest command returns configured role metadata and a health observation; it does not prove which model served a completion.",
      "seed_method": "cli",
      "records": [
        "Invoke the worktree absolute `./bin/holo manifest:resolve divergent`; parse actual stdout and preserve role, endpoint, provider, litellmModelId, modelRevision, healthy and allowEscape.",
        "The planning snapshot had litellmModelId=implementer and configured modelRevision=Qwen3.6-35B-A3B-MLX-8bit while substrate inventory differed. Treat these as observed configuration data, never actual model completion identity."
      ]
    },
    "missing_service_probe": {
      "description": "Unused local endpoint for fail-closed probing.",
      "seed_method": "cli",
      "records": [
        "http://127.0.0.1:9",
        "connection refused is the expected real failure mode"
      ]
    },
    "shared_fixture_contract": {
      "description": "Fresh service observations and owned lifecycle handles generated by the actual fixture module.",
      "seed_method": "cli",
      "records": [
        "createFulcrumTestContext invokes the worktree ./bin/holo and creates one real isolated migrated database.",
        "withExclusiveRouterBinding snapshots the actual managed router and exclusively owns its temporary activation/restore window. No helper returns a canned service result."
      ]
    },
    "isolated_postgres": {
      "description": "Real local PostgreSQL admin capability and an empty uniquely named test-owned database; no shared database mutation.",
      "seed_method": "cli",
      "records": [
        "Resolve the existing operator database credentials without printing them; create database holocron_fulcrum_s04_<nonce> with an ownership token stored in the private fixture receipt.",
        "Invoke the worktree real migration runner with only the newly created database URL; seed no claims, attempts, gate results or model telemetry."
      ]
    },
    "managed_router_baseline": {
      "description": "The actual configured router has a reconciled fleet receipt, PID/start identity, config/render hashes and no competing test lease.",
      "seed_method": "cli",
      "records": [
        "Read the active fleet document, actual managed receipt under ~/.fleet/.run/<node_id> and actual listener argv. Reject an unowned/mismatched listener before mutation.",
        "Use the exact verified fleet/bin/fleet lifecycle and scratch JSON digest record workflow described in boundary_contracts. No inference completion is required for the harness-only baseline restart proof; later callers own completion identity proof."
      ]
    }
  }
}
-->
</details>
