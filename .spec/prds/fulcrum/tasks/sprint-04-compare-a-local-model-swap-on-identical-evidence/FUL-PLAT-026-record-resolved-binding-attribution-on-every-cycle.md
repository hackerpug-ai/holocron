# Task FUL-PLAT-026: Record resolved binding attribution on every cycle

> Sprint: [Sprint 04](./SPRINT.md)
> Status: ✅ Completed
> Commit: 68f7a1c8ebcf
> Type: FEATURE
> Priority: P1
> Points: 3
> Assignee: mastra-implementer
> Reviewer: mastra-reviewer
> Proposed By: mastra-planner
> Remediated By: mastra-implementer
> TDD Mode: red_first
> RED_GREEN_REQUIRED: yes

## What this does

Persist and expose actual model binding attribution for every committed Fulcrum cycle using the capture producer and a shared deterministic guard.

## Why

A later A/B router swap must not relabel historical evidence, and ASSAY/CHALLENGE must be different actual models within each cycle.

## How to verify

- `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION` — Every task-owned assertion runs against real CLI/PostgreSQL state and its required real fleet evidence; save the first red and passing output. No mocks or skip switches.
- `pnpm typecheck` — Exit 0; the new typed command, persistence and consumer boundaries compile.
- `pnpm biome check --no-errors-on-unmatched packages/platform/src/fulcrum tests/sprint-04` — Exit 0 for touched producer/consumer code and sprint-owned tests; do not bypass commit hooks.

## Scope

- packages/platform/src/fulcrum/cycle-attribution.ts
- packages/platform/src/cli/commands/fulcrum-binding-attribution.ts
- packages/platform/src/cli/holo.ts
- packages/platform/src/db/schema/fulcrum-bindings.ts
- packages/platform/src/db/migrations/0047_fulcrum_cycle_binding_attribution.sql
- packages/platform/src/mission/runtime.ts
- packages/platform/src/mission/cycle.ts
- packages/platform/src/mission/registry.ts
- tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts
- packages/platform/src/db/schema/mission.ts

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

## Background

```json
{
  "problem": "Current mission rows freeze configuration but do not establish which concrete provider model served each committed cycle.",
  "why": "A later A/B router swap must not relabel historical evidence, and ASSAY/CHALLENGE must be different actual models within each cycle.",
  "current": "028 creates actual response-backed invocation records; runtime.ts and cycle.ts still need a shared immutable commit attribution projection.",
  "desired": "Every committed Fulcrum initial/continued cycle references its exact source pack and actual ASSAY/CHALLENGE invocation identities, readable after later cycles without inference."
}
```

## Specification

Persist and expose actual model binding attribution for every committed Fulcrum cycle using the capture producer and a shared deterministic guard.

The binding-attribution CLI returns immutable per-cycle snapshots correlated to real response headers, exact invocation IDs and pinned source digests; historical snapshots stay byte-equivalent after another cycle.

## Critical constraints

- MUST derive cycle attribution solely from persisted actual response-backed invocation identities; never from current manifest, request aliases or random suffixes.
- MUST enforce ASSAY and CHALLENGE have different servedModel/revision identities before the real commit/admission boundary.
- MUST persist attribution in the same PostgreSQL transaction as cycle commit, keyed by runId and cycleIndex with immutable snapshot digest.
- NEVER rewrite old attribution after a new cycle, role resolution or router rebind. Missing or conflicting identity fails closed and retains the underlying failed invocation audit.
- STRICTLY cover both initial evidence-research Fulcrum runtime and continued mission:cycle execution using the same capture/validation service.

## Acceptance criteria

### AC-1: Committed cycle stores exact served-model provenance [PRIMARY]

GIVEN: A real capture has completed its first Fulcrum cycle with distinct actual research models.

WHEN: The operator requests binding attribution for its output-bound run ID R.

THEN: The committed cycle snapshot references the actual ASSAY/CHALLENGE invocation IDs, corresponding provider headers and exact pinned source digest. The mission_runs row also names that actual initial served-model pair in resolved_bindings_json.

TDD_STATE: none

PRIMARY: `true`

FLOW_REF: `FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION`

TEST_FILE: `tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-PLAT-026-1",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-1",
  "primary": true,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses",
  "cases": [
    {
      "start_ref": "real_completed_capture",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Run `holo fulcrum:binding-attribution` with output-bound R and `--json`.",
          "Join the returned cycle invocation IDs to actual 028 invocation records and independently compare source/response hashes."
        ]
      },
      "end_state": {
        "must_observe": [
          "`cycles.length >= 1`, `cycleIndex = 0` for the initial cycle, and `packDigest = A.packDigest`.",
          "The snapshot `assay.responseModelId` and `challenge.responseModelId` equal their respective actual response headers; invocation IDs each resolve to exactly one persisted actual call.",
          "`assay.servedModel != challenge.servedModel`, a nonempty `snapshotDigest`, and a real `committedAt` exist on the committed cycle.",
          "The real `mission_runs.resolved_bindings_json` references the same initial snapshot ID and actual ASSAY/CHALLENGE servedModel pair, separately from configured role resolution."
        ],
        "must_not_observe": [
          "Only configured roleResolutionJson or request aliases presented as cycle provenance.",
          "A completed cycle with missing invocation IDs or equal actual models.",
          "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The attribution writer is disconnected from the real commit.",
      "The snapshot uses current config or random instance labels instead of actual response identities.",
      "The real operation is omitted, replaced by a no-op, or returns the same static result for different inputs."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-2: A later cycle preserves historical attribution

GIVEN: The first cycle snapshot S0 and its digest H0 were read from the real command.

WHEN: The operator runs a continued mission cycle and reads the initial cycle again.

THEN: A second cycle has fresh invocation IDs while the original cycle snapshot and its digest remain identical.

TDD_STATE: none

PRIMARY: `false`

FLOW_REF: `FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION`

TEST_FILE: `tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-PLAT-026-2",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-2",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses",
  "cases": [
    {
      "start_ref": "real_completed_capture",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Save the exact canonical snapshot for `holo fulcrum:binding-attribution` R `--cycle 0 --json`.",
          "Run `holo mission:cycle` R `--json`, then request all attribution for R and read cycle 0 again."
        ]
      },
      "end_state": {
        "must_observe": [
          "`cycles.length >= 2` and cycle 1 invocation IDs differ from cycle 0 invocation IDs.",
          "The canonical cycle 0 snapshot is byte-identical to S0 and `snapshotDigest = H0`; both cycle snapshots reference actual persisted invocation rows."
        ],
        "must_not_observe": [
          "The new cycle overwrites cycle 0, rewrites its served model or reuses its invocation IDs.",
          "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The history is rendered from current configuration or an overwritten latest-only record.",
      "Continued cycles bypass the shared real producer and commit attribution.",
      "The real operation is omitted, replaced by a no-op, or returns the same static result for different inputs."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-3: Distinctness compares concrete models rather than labels

GIVEN: A completed real cycle supplies two actual ResolvedBindingV1 records.

WHEN: The shared pure guard evaluates the actual pair and then evaluates two copies of one actual served identity with different requested labels/deployment decorations.

THEN: The actual distinct pair passes, but equal served-model identities throw FULCRUM_BINDING_COLLISION regardless of aliases or random decorations.

TDD_STATE: none

PRIMARY: `false`

FLOW_REF: `FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION`

TEST_FILE: `tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-PLAT-026-3",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-3",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses",
  "cases": [
    {
      "start_ref": "real_completed_capture",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Read the real cycle through `holo fulcrum:binding-attribution` R `--json` and call exported `assertDistinctServedBindings` on its actual pair.",
          "Call that same pure guard with the real ASSAY served identity supplied for both operands, changing only the diagnostic requested labels or deployment decorations. This is a deterministic value-input guard test, not a mocked provider response or fabricated persisted cycle."
        ]
      },
      "end_state": {
        "must_observe": [
          "The actual two-model pair yields a nonempty validated `bindingId` that equals the persisted cycle bindingId.",
          "The equal-model value case throws literal `FULCRUM_BINDING_COLLISION` despite different diagnostic labels."
        ],
        "must_not_observe": [
          "Equal actual `servedModel` values passing because aliases, endpoints or random instance IDs differ.",
          "A new persisted cycle fabricated for the pure guard negative case.",
          "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The guard compares aliases, endpoint placement or random IDs rather than concrete model identity.",
      "The runtime omits the shared guard before its real commit.",
      "The real operation is omitted, replaced by a no-op, or returns the same static result for different inputs."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-4: Attribution reads history without re-resolving inference

GIVEN: A real committed cycle and a nonexistent all-zero run ID are available.

WHEN: The operator requests both through the attribution CLI under passive process observation.

THEN: The real run returns its stored nonempty snapshot; the missing run returns a typed error, and neither request calls inference or rewrites attribution.

TDD_STATE: none

PRIMARY: `false`

FLOW_REF: `FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION`

TEST_FILE: `tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-PLAT-026-4",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-4",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses",
  "cases": [
    {
      "start_ref": "real_completed_capture",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Read attribution for R and then run `holo fulcrum:binding-attribution 00000000-0000-0000-0000-000000000000 --json`.",
          "Record process-scoped attempted destinations and snapshot row hashes before and after."
        ]
      },
      "end_state": {
        "must_observe": [
          "The real response retains `cycles.length >= 1` and its original nonempty `snapshotDigest`.",
          "The nonexistent run exits nonzero with literal `FULCRUM_CYCLE_ATTRIBUTION_NOT_FOUND`.",
          "New provider request count equals `0` and the stored snapshot hashes remain unchanged."
        ],
        "must_not_observe": [
          "A current-manifest snapshot substituted for a missing historical run, or an empty successful response.",
          "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "History reading secretly resolves or calls a current model.",
      "A missing record becomes an empty success or a synthesized attribution.",
      "The real operation is omitted, replaced by a no-op, or returns the same static result for different inputs."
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
| TC-1 | The committed cycle snapshot references the actual ASSAY/CHALLENGE invocation IDs, corresponding provider headers and exact pinned source digest. The mission_runs row also names that actual initial served-model pair in resolved_bindings_json. | AC-1 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION` |
| TC-2 | A second cycle has fresh invocation IDs while the original cycle snapshot and its digest remain identical. | AC-2 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION` |
| TC-3 | The actual distinct pair passes, but equal served-model identities throw FULCRUM_BINDING_COLLISION regardless of aliases or random decorations. | AC-3 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION` |
| TC-4 | The real run returns its stored nonempty snapshot; the missing run returns a typed error, and neither request calls inference or rewrites attribution. | AC-4 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION` |

## Fixtures

```json
{
  "real_held_out_pack": {
    "description": "Five real versioned repository source documents imported through the production pack CLI into an isolated real PostgreSQL test namespace, with no existing corpus requirement.",
    "seed_method": "cli",
    "records": [
      "Use an isolated real PostgreSQL database or schema owned by this test run and apply the real platform migrations through the FUL-INFRA-012 harness. Do not reset or truncate holocron_nonprod or another actor's database. Begin with zero owned source, capture and outcome records.",
      "Use these five actual versioned repository documents as source artifacts: .spec/prds/fulcrum/02-roles.md, .spec/prds/fulcrum/04-uc-lis.md, .spec/prds/fulcrum/05-uc-cyc.md, .spec/prds/fulcrum/07-uc-gate.md, .spec/prds/fulcrum/10-e2e-testing-criteria.md. Read their complete bytes and save the Git SHA, path and actual SHA-256. Never create claim, quote, admission or metric outputs in this manifest.",
      "Create a temporary contract.json from devRevenueMissionContract in packages/platform/src/fulcrum/missions/dev-revenue.ts, with missionId=s04-binding-proof, a rootQuestion about the supplied repository requirements, and the operator-declared local.repo tier for these self-sourced repository documents. Apply the folder with `holo fulcrum:mission-apply`. Use a run-specific mission suffix for isolation; record the actual contract digest.",
      "Write an input manifest {schemaVersion:1,artifacts:[{path,title,sourceUrl,sourceDomain:\"local.repo\",retrievedAt,sha256}]} describing the five real files and their observed hashes/timestamps; sourceUrl is the honest file URI. Run `holo fulcrum:binding-pack import --mission s04-binding-proof --manifest` with that file and `--label s04-held-out-v1 --max-output-tokens 4096 --json`. This new production command owns real source ingestion and pinning; bind P, D and source IDs to its returned JSON.",
      "Independently SELECT the returned source rows and verify five distinct IDs, exact normalizedText bytes and content_hash=SHA256(normalizedText). No INSERT of claims, attempts, telemetry, admission status, capture or quality results is allowed in fixtures. Product import receives source documents only and performs the actual source writes."
    ]
  },
  "real_completed_capture": {
    "description": "A real run through the pinned-pack producer, preserving actual observed model outcomes.",
    "seed_method": "cli",
    "records": [
      "Build real_held_out_pack, then run `holo fulcrum:binding-capture run --mission s04-binding-proof --pack` with P plus `--invocations 5 --idempotency-key s04-capture-A --json`; bind A to captureId and R to the returned runIds. Preserve full CLI output and the real response/telemetry correlation.",
      "Require at least one emitted attempt for positive measurement and attribution assertions. Provider quality is not fixed: derive Q, A_count and C_count from archived real emitted members and deterministic gate results. If the bounded run produces none, retain the incomplete/empty evidence and fail the positive fixture instead of injecting attempts, extending an unbounded loop or skipping.",
      "Capture all raw responses, source hashes and typed attempt payloads through the product show command. Use a separate read-only SQL connection for independent identity/count and immutability assertions."
    ]
  },
  "real_zero_emission": {
    "description": "A real token-limited extraction request cannot emit a complete structured claim; its invocation must survive as audit history.",
    "seed_method": "cli",
    "records": [
      "Pin the same five real source IDs with label s04-one-token and `--max-output-tokens 1`; this creates a different settings digest. Run the real capture producer once with `--invocations 1 --idempotency-key s04-empty-audit --json` and keep its exit code and captureId.",
      "Inspect rawOutput and require that it contains no complete emitted claim array members. A valid empty array, empty content, or truncated/unparseable output is retained with the actual terminal status, telemetryId and response digest. Never replace provider output or configure a fake endpoint."
    ]
  }
}
```

## Reading list

- packages/platform/src/mission/runtime.ts:966-1158 — Initial Fulcrum stage and commit handoff
- packages/platform/src/mission/cycle.ts:195-500 — Continued-cycle execution and durable commit
- packages/platform/src/db/schema/mission.ts:75-156 — Existing mission_runs; do not invent a replacement cycles table
- packages/platform/src/mission/registry.ts:130-178 — Registered typed research output schemas
- .spec/prds/fulcrum/04-uc-lis.md:43-62 — Actual model distinctness and binding comparison

## Guardrails

WRITE-ALLOWED:

- packages/platform/src/fulcrum/cycle-attribution.ts
- packages/platform/src/cli/commands/fulcrum-binding-attribution.ts
- packages/platform/src/cli/holo.ts
- packages/platform/src/db/schema/fulcrum-bindings.ts
- packages/platform/src/db/migrations/0047_fulcrum_cycle_binding_attribution.sql
- packages/platform/src/mission/runtime.ts
- packages/platform/src/mission/cycle.ts
- packages/platform/src/mission/registry.ts
- tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts
- packages/platform/src/db/schema/mission.ts

WRITE-PROHIBITED:

- packages/platform/src/inference/resolve-model.ts
- packages/platform/src/fulcrum/brief-renderer.ts
- packages/mobile/
- packages/web/
- tests/sprint-01/
- tests/sprint-02/
- tests/sprint-03/
- /Users/justinrich/models/

Additional operational boundaries:

```json
{}
```

Supersedes existing tests:

```json
[]
```

## Code pattern and design

```json
{
  "references": [
    "ADR-007",
    "ADR-008",
    ".spec/prds/fulcrum/05-uc-cyc.md:111"
  ],
  "pattern": "Create an append-only provenance projection at the existing transaction boundary and expose it through a database-only CLI reader.",
  "pattern_source": "packages/platform/src/mission/runtime.ts; packages/platform/src/mission/cycle.ts; packages/platform/src/db/migrations/0042_fulcrum_evidence_immutability.sql",
  "anti_pattern": "Re-read current config when rendering history, compare aliases/random instance IDs, or persist a successful cycle before identity validation.",
  "implementation_steps": [
    "Add fulcrum_cycle_bindings through migration 0047 and schema declarations: run_id, cycle_index, pack_id/digest, binding_id, assay/challenge invocation IDs, typed snapshot JSON, snapshot_digest, committed_at; unique(run_id,cycle_index), foreign keys, append-only DML/TRUNCATE protection and proper grants. Existing mission_runs remains the cycle/run authority.",
    "Migration 0047 also adds typed resolved_bindings_json to mission_runs and its Drizzle schema. At initial Fulcrum commit, persist the actual ASSAY/CHALLENGE pair and cycle snapshot ID here, separately from configured role_resolution_json/model_revisions_json. Subsequent cycles append their own fulcrum_cycle_bindings records and never rewrite the initial snapshot. Thus each actual Fulcrum mission_runs row names the concrete served models as T-LIS-014 requires, while continued-cycle history remains normalized.",
    "Implement assertDistinctServedBindings using the normalized concrete servedModel/revision identity from ResolvedBindingV1. Distinct deployment IDs or endpoints do not establish distinct models. Validate exactly one ASSAY and one CHALLENGE identity for the committed pair and their invocation/run/pack correspondence.",
    "Wire initial and continued Fulcrum commit paths to consume the real 028 producer output, validate distinctness, and atomically append cycle attribution alongside their existing commit writes. Fail with FULCRUM_BINDING_UNRESOLVED or FULCRUM_BINDING_COLLISION before successful commit if provenance is absent or actual models match; preserve invocation audit.",
    "Register binding-attribution RUN_ID [--cycle N] --json and loadCycleBindingAttribution. Read stored snapshots only. Unknown run/cycle returns FULCRUM_CYCLE_ATTRIBUTION_NOT_FOUND; no resolver, health probe, inference or current-manifest replacement.",
    "Extend the same new sprint cycle-attribution test after 028 secondary assertions; this task owns the flow's unique primary AC. Drive both real initial capture and mission:cycle continuation. Real router A/B/restore operations are owned later by 013; it extends the same history invariant under actual rebind, without introducing a backward task dependency."
  ]
}
```

## Agent instructions

For each AC, write the real integration or end-to-end test first. Record its failing output at the product surface. Implement the behavior, rerun the exact verify command, and retain the resulting evidence. Refactor only while that proof stays green. Never substitute mocks, injected product results, runtime skips, or successful no-ops for the required dependency.

## Orchestrator verification protocol

Independently run the task-local verification gates and inspect their captured product results. Run the governed surface and cold-boot checks on the actual tests. Require exact flow ownership and matching human and machine proof fields. After integration, replay the named journey. Planning validation alone does not prove implemented behavior.

## Agent assignment

Implementer: mastra-implementer. Mastra implementer owns both mission execution and PostgreSQL commit boundaries; reviewer verifies real persisted stage/cycle evidence and avoids configured-model assumptions.

Reviewer: mastra-reviewer.

## Evidence gates

- tests: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION` — Every task-owned assertion runs against real CLI/PostgreSQL state and its required real fleet evidence; save the first red and passing output. No mocks or skip switches.
- typecheck: `pnpm typecheck` — Exit 0; the new typed command, persistence and consumer boundaries compile.
- lint: `pnpm biome check --no-errors-on-unmatched packages/platform/src/fulcrum tests/sprint-04` — Exit 0 for touched producer/consumer code and sprint-owned tests; do not bypass commit hooks.

## Review criteria

- Every AC and TC has real captured proof from its named command.
- The test fails when the product behavior is absent; no fabricated outputs or skipped dependencies.
- Only declared files changed; all applicable hooks pass.

## Coding standards

- /Users/justinrich/Projects/brain/docs/ROOT-CONTEXT.md
- AGENTS.md

## Dependencies

```json
{
  "depends_on": [
    "FUL-INFRA-012",
    "FUL-PLAT-028",
    "FUL-PLAT-025"
  ],
  "blocks": [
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
    "CAP-INFER-01",
    "CAP-EVIDENCE-01"
  ],
  "provides": [
    "loadCycleBindingAttribution",
    "immutable per-cycle binding snapshots",
    "header-derived ASSAY/CHALLENGE distinctness guard",
    "binding-attribution CLI"
  ],
  "consumes": [
    "BindingInvocationV1 and BindingCaptureV1",
    "actual mission run/stage transaction context",
    "pure capture integrity validation"
  ],
  "boundary_contracts": [
    "FUL-PLAT-028 owns binding-contract.ts: strict Zod schemas and inferred types BindingPackV1, ResolvedBindingV1, BindingInvocationV1, BindingAttemptV1, BindingCaptureV1. JSON uses camelCase. No arbitrary records on governance or result fields.",
    "BindingPackV1 = {schemaVersion:1,packId,missionId,label,version,packDigest,sources:[{sourceId,sha256,normalizedText,sourceDomain,retrievedAt}],settings:{promptVersion,gateVersion,contractVersion,maxOutputTokens}}. Canonical SHA-256 covers sorted source IDs plus full source bytes and evaluation settings; version and snapshot are immutable.",
    "ResolvedBindingV1 = {role,provider:\"fleet\",routerBase,apiBase,responseModelId,servedModel,revision:null|string,modelInfoDigest,modelInfoEntry,telemetryId}. responseModelId and apiBase come from x-litellm-model-id and x-litellm-model-api-base on the actual response and must match one GET /model/info entry. servedModel is that entry's concrete litellm_params.model; configured aliases, health and random instance suffixes never establish identity. Keep diagnostic requested alias separately. Derive bindingId from the role-to-servedModel/revision pair; deployment IDs remain provenance, so homogeneous mini failover is not a model swap.",
    "BindingInvocationV1 = {invocationId,captureId,runId,stageRunId,stage:\"ASSAY\"|\"CHALLENGE\",ordinal,status:\"completed\"|\"empty\"|\"parse_error\"|\"provider_error\",responseDigest,rawOutput,emittedCount,binding:null|ResolvedBindingV1,telemetryId,errorCode:null|string}. Persist every real invocation including provider failures before surfacing its error; no raw authorization headers or secrets.",
    "BindingAttemptV1 = {attemptId,invocationId,ordinal,kind:\"extracted_claim\"|\"refuting_claim\",sourceId:null|string,candidateId:null|string,claimId:null|string,quoteText:null|string,quoteVerified:boolean,admitted:boolean,rejectionReasons:string[],payloadDigest}. Every emitted array member has a stable invocation+ordinal ID, including schema-invalid/rejected members. An unparseable whole response has an invocation audit and zero emitted attempts; never derive one claim from prose or one attempt from one call.",
    "BindingCaptureV1 = {schemaVersion:1,captureId,missionId,packId,packVersion,packDigest,settingsDigest,bindingId:null|string,status:\"complete\"|\"incomplete\",runIds:string[],sourceDigests:[{sourceId,sha256}],invocations:BindingInvocationV1[],attempts:BindingAttemptV1[],queuedQuestions:[{questionId,candidateId,originRunId,originInvocationId,originCaptureId,originBindingId,text,queuedAt}],captureDigest}. A complete comparable capture has one actual model per role throughout its runs and distinct served models between roles. Incomplete and zero-emission captures remain inspectable; incomplete captures do not acquire fabricated rate results.",
    "New CLI owned by 028: holo fulcrum:binding-pack pin --mission M --sources CSV --label L --max-output-tokens N --json; holo fulcrum:binding-pack show PACK_ID --json; holo fulcrum:binding-pack verify PACK_ID --json; holo fulcrum:binding-capture run --mission M --pack PACK_ID --invocations N --idempotency-key KEY [--expect-pack-digest SHA256] --json; holo fulcrum:binding-capture show CAPTURE_ID --json. IDs/CSV/SHA256 in recipes are variables read from real command JSON, never literal placeholder IDs. N is bounded 1..20 invocations per role and output tokens 1..4096. The run executes one ASSAY/CHALLENGE pair per iteration unless a real stage failure stops it. It returns actual counts, not requested claim quotas. Exit 0 is complete; incomplete returns exit 1 plus captureId and typed error. Show succeeds for both complete and incomplete audit captures.",
    "FUL-PLAT-025 owns loadBindingMeasurementInput(sql,{captureId}) -> validated BindingCaptureV1; assertComparableBindings(a,b) -> {packId,packVersion,packDigest,settingsDigest,bindingIds:[a,b]} or typed error; ratioFromCounts({numerator,denominator,minimumAttempts,sourceCount?,minimumSources?}) -> {state:\"measured\"|\"insufficient_n\",numerator,denominator,rate:number|null,sourceCount?}. Validate finite nonnegative integers, numerator<=denominator, denominator 0 yields insufficient_n/rate:null. This is pure arithmetic and identity validation. 022/023/024 own which actual ledger rows form each metric and add explicit named result fields; there is no plugin registry, no placeholder metric, and no prior rate opinion.",
    "FUL-PLAT-025 CLI holo fulcrum:binding-measure CAPTURE_ID [--compare CAPTURE_ID_B] --json returns {schemaVersion:1,captureId,packId,packVersion,packDigest,settingsDigest,bindingId,status,counts:{invocations,assayEmitted,challengeEmitted,rejected,sourceCount},inputDigest}. It initially has no domain rate fields. 022/023/024 extend this exact result with assay/challenge/laterDisconfirm. The comparison flag verifies complete captures have equal pack/settings/digests and different role-to-servedModel bindings; otherwise typed nonzero error, never mixed averages.",
    "FUL-PLAT-026 owns loadCycleBindingAttribution(sql,{runId,cycleIndex?}) and holo fulcrum:binding-attribution RUN_ID [--cycle N] --json -> {runId,cycles:[{cycleIndex,packId,packDigest,bindingId,assay:ResolvedBindingV1,challenge:ResolvedBindingV1,invocationIds,snapshotDigest,committedAt}]}. Initial and continued Fulcrum cycles use the same producer/validator, persist immutable provenance at the real commit boundary, and reject actual served-model equality before admitting cycle evidence.",
    "028 additionally owns `holo fulcrum:binding-pack import --mission M --manifest FILE --label L --max-output-tokens N --json`: strict source-artifact manifest schemaVersion=1, artifacts[{path,title,sourceUrl,sourceDomain,retrievedAt,sha256}]. Read actual UTF-8 file bytes, verify declared hashes, normalize only documented line endings, record honest source provenance and normalized hash, and insert/reuse canonical sources through binding-capture.ts before atomically pinning their IDs. Imported local artifacts use source_kind=self_sourced and self_sourced=true; never label them as fetched third-party material. Conflicting/missing files fail before a pack is committed. The manifest cannot contain claims, attempts, passesGate, quoteVerified, scores or provider outcomes. Import requires no inference/embedding or existing corpus. Existing document ingest does not currently populate normalized_text and is not assumed to satisfy this source-artifact contract.",
    "028 owns packages/platform/src/fulcrum/model-client.ts: runFulcrumModelCall accepts only role divergent or convergent, loads the current endpoint/capacity configuration, and uses the existing runFleetModelCall resolveOptions.manifest parameter with a validated per-call manifest copy whose selected litellmModelId is the canonical role name itself. Do not mutate the cached/global manifest or preserve coder aliases as request model names. The adapter preserves the configured loopback endpoint and limits, forces allowEscape=false, verifies the actual /model/info group exists, and keeps configured modelRevision diagnostic-only. Both initial/continued Fulcrum producers call this instrumented adapter. This deterministic vocabulary adapter makes fleet.roles.divergent/convergent.weights swaps affect real requests despite the currently observed legacy divergent→implementer manifest map; it introduces no host/model setting or fallback role in Fulcrum."
  ]
}
```

## Notes

```json
[
  "The real config-only A/B/restore proof is assigned to 013 and must read the cycle 0 snapshot before/after rebind; this task supplies the causal provenance and immutable history it relies on.",
  "The deterministic equal-identity negative case uses values from a real capture and calls a pure guard; it does not mock a network service, seed a successful ledger row or claim that a router rebind ran."
]
```

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-PLAT-026",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "description": "GIVEN A real capture has completed its first Fulcrum cycle with distinct actual research models. WHEN The operator requests binding attribution for its output-bound run ID R. THEN The committed cycle snapshot references the actual ASSAY/CHALLENGE invocation IDs, corresponding provider headers and exact pinned source digest. The mission_runs row also names that actual initial served-model pair in resolved_bindings_json.",
      "maps_to_ac": null,
      "primary": true,
      "flow_ref": "FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION",
      "test_file": "tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts",
      "test_function": "FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION",
      "test_tier": "integration",
      "verification_service": "real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "scenario": {
        "id": "SC-FUL-PLAT-026-1",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-1",
        "primary": true,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses",
        "cases": [
          {
            "start_ref": "real_completed_capture",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Run `holo fulcrum:binding-attribution` with output-bound R and `--json`.",
                "Join the returned cycle invocation IDs to actual 028 invocation records and independently compare source/response hashes."
              ]
            },
            "end_state": {
              "must_observe": [
                "`cycles.length >= 1`, `cycleIndex = 0` for the initial cycle, and `packDigest = A.packDigest`.",
                "The snapshot `assay.responseModelId` and `challenge.responseModelId` equal their respective actual response headers; invocation IDs each resolve to exactly one persisted actual call.",
                "`assay.servedModel != challenge.servedModel`, a nonempty `snapshotDigest`, and a real `committedAt` exist on the committed cycle.",
                "The real `mission_runs.resolved_bindings_json` references the same initial snapshot ID and actual ASSAY/CHALLENGE servedModel pair, separately from configured role resolution."
              ],
              "must_not_observe": [
                "Only configured roleResolutionJson or request aliases presented as cycle provenance.",
                "A completed cycle with missing invocation IDs or equal actual models.",
                "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The attribution writer is disconnected from the real commit.",
            "The snapshot uses current config or random instance labels instead of actual response identities.",
            "The real operation is omitted, replaced by a no-op, or returns the same static result for different inputs."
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
      "id": "AC-2",
      "type": "acceptance_criterion",
      "description": "GIVEN The first cycle snapshot S0 and its digest H0 were read from the real command. WHEN The operator runs a continued mission cycle and reads the initial cycle again. THEN A second cycle has fresh invocation IDs while the original cycle snapshot and its digest remain identical.",
      "maps_to_ac": null,
      "primary": false,
      "flow_ref": "FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION",
      "test_file": "tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts",
      "test_function": "FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION",
      "test_tier": "integration",
      "verification_service": "real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "scenario": {
        "id": "SC-FUL-PLAT-026-2",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-2",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses",
        "cases": [
          {
            "start_ref": "real_completed_capture",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Save the exact canonical snapshot for `holo fulcrum:binding-attribution` R `--cycle 0 --json`.",
                "Run `holo mission:cycle` R `--json`, then request all attribution for R and read cycle 0 again."
              ]
            },
            "end_state": {
              "must_observe": [
                "`cycles.length >= 2` and cycle 1 invocation IDs differ from cycle 0 invocation IDs.",
                "The canonical cycle 0 snapshot is byte-identical to S0 and `snapshotDigest = H0`; both cycle snapshots reference actual persisted invocation rows."
              ],
              "must_not_observe": [
                "The new cycle overwrites cycle 0, rewrites its served model or reuses its invocation IDs.",
                "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The history is rendered from current configuration or an overwritten latest-only record.",
            "Continued cycles bypass the shared real producer and commit attribution.",
            "The real operation is omitted, replaced by a no-op, or returns the same static result for different inputs."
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
      "id": "AC-3",
      "type": "acceptance_criterion",
      "description": "GIVEN A completed real cycle supplies two actual ResolvedBindingV1 records. WHEN The shared pure guard evaluates the actual pair and then evaluates two copies of one actual served identity with different requested labels/deployment decorations. THEN The actual distinct pair passes, but equal served-model identities throw FULCRUM_BINDING_COLLISION regardless of aliases or random decorations.",
      "maps_to_ac": null,
      "primary": false,
      "flow_ref": "FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION",
      "test_file": "tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts",
      "test_function": "FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION",
      "test_tier": "integration",
      "verification_service": "real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "scenario": {
        "id": "SC-FUL-PLAT-026-3",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-3",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses",
        "cases": [
          {
            "start_ref": "real_completed_capture",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Read the real cycle through `holo fulcrum:binding-attribution` R `--json` and call exported `assertDistinctServedBindings` on its actual pair.",
                "Call that same pure guard with the real ASSAY served identity supplied for both operands, changing only the diagnostic requested labels or deployment decorations. This is a deterministic value-input guard test, not a mocked provider response or fabricated persisted cycle."
              ]
            },
            "end_state": {
              "must_observe": [
                "The actual two-model pair yields a nonempty validated `bindingId` that equals the persisted cycle bindingId.",
                "The equal-model value case throws literal `FULCRUM_BINDING_COLLISION` despite different diagnostic labels."
              ],
              "must_not_observe": [
                "Equal actual `servedModel` values passing because aliases, endpoints or random instance IDs differ.",
                "A new persisted cycle fabricated for the pure guard negative case.",
                "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The guard compares aliases, endpoint placement or random IDs rather than concrete model identity.",
            "The runtime omits the shared guard before its real commit.",
            "The real operation is omitted, replaced by a no-op, or returns the same static result for different inputs."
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
      "id": "AC-4",
      "type": "acceptance_criterion",
      "description": "GIVEN A real committed cycle and a nonexistent all-zero run ID are available. WHEN The operator requests both through the attribution CLI under passive process observation. THEN The real run returns its stored nonempty snapshot; the missing run returns a typed error, and neither request calls inference or rewrites attribution.",
      "maps_to_ac": null,
      "primary": false,
      "flow_ref": "FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION",
      "test_file": "tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts",
      "test_function": "FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION",
      "test_tier": "integration",
      "verification_service": "real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "scenario": {
        "id": "SC-FUL-PLAT-026-4",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-4",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses",
        "cases": [
          {
            "start_ref": "real_completed_capture",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Read attribution for R and then run `holo fulcrum:binding-attribution 00000000-0000-0000-0000-000000000000 --json`.",
                "Record process-scoped attempted destinations and snapshot row hashes before and after."
              ]
            },
            "end_state": {
              "must_observe": [
                "The real response retains `cycles.length >= 1` and its original nonempty `snapshotDigest`.",
                "The nonexistent run exits nonzero with literal `FULCRUM_CYCLE_ATTRIBUTION_NOT_FOUND`.",
                "New provider request count equals `0` and the stored snapshot hashes remain unchanged."
              ],
              "must_not_observe": [
                "A current-manifest snapshot substituted for a missing historical run, or an empty successful response.",
                "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "History reading secretly resolves or calls a current model.",
            "A missing record becomes an empty success or a synthesized attribution.",
            "The real operation is omitted, replaced by a no-op, or returns the same static result for different inputs."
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
      "description": "The committed cycle snapshot references the actual ASSAY/CHALLENGE invocation IDs, corresponding provider headers and exact pinned source digest. The mission_runs row also names that actual initial served-model pair in resolved_bindings_json.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION",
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
      "description": "A second cycle has fresh invocation IDs while the original cycle snapshot and its digest remain identical.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION",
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
      "description": "The actual distinct pair passes, but equal served-model identities throw FULCRUM_BINDING_COLLISION regardless of aliases or random decorations.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION",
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
      "description": "The real run returns its stored nonempty snapshot; the missing run returns a typed error, and neither request calls inference or rewrites attribution.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION",
      "maps_to_ac": "AC-4",
      "satisfied": null,
      "evidence": null,
      "remediation": null,
      "last_evaluated_cycle": null,
      "last_evaluated_commit": null
    }
  ],
  "fixtures": {
    "real_held_out_pack": {
      "description": "Five real versioned repository source documents imported through the production pack CLI into an isolated real PostgreSQL test namespace, with no existing corpus requirement.",
      "seed_method": "cli",
      "records": [
        "Use an isolated real PostgreSQL database or schema owned by this test run and apply the real platform migrations through the FUL-INFRA-012 harness. Do not reset or truncate holocron_nonprod or another actor's database. Begin with zero owned source, capture and outcome records.",
        "Use these five actual versioned repository documents as source artifacts: .spec/prds/fulcrum/02-roles.md, .spec/prds/fulcrum/04-uc-lis.md, .spec/prds/fulcrum/05-uc-cyc.md, .spec/prds/fulcrum/07-uc-gate.md, .spec/prds/fulcrum/10-e2e-testing-criteria.md. Read their complete bytes and save the Git SHA, path and actual SHA-256. Never create claim, quote, admission or metric outputs in this manifest.",
        "Create a temporary contract.json from devRevenueMissionContract in packages/platform/src/fulcrum/missions/dev-revenue.ts, with missionId=s04-binding-proof, a rootQuestion about the supplied repository requirements, and the operator-declared local.repo tier for these self-sourced repository documents. Apply the folder with `holo fulcrum:mission-apply`. Use a run-specific mission suffix for isolation; record the actual contract digest.",
        "Write an input manifest {schemaVersion:1,artifacts:[{path,title,sourceUrl,sourceDomain:\"local.repo\",retrievedAt,sha256}]} describing the five real files and their observed hashes/timestamps; sourceUrl is the honest file URI. Run `holo fulcrum:binding-pack import --mission s04-binding-proof --manifest` with that file and `--label s04-held-out-v1 --max-output-tokens 4096 --json`. This new production command owns real source ingestion and pinning; bind P, D and source IDs to its returned JSON.",
        "Independently SELECT the returned source rows and verify five distinct IDs, exact normalizedText bytes and content_hash=SHA256(normalizedText). No INSERT of claims, attempts, telemetry, admission status, capture or quality results is allowed in fixtures. Product import receives source documents only and performs the actual source writes."
      ]
    },
    "real_completed_capture": {
      "description": "A real run through the pinned-pack producer, preserving actual observed model outcomes.",
      "seed_method": "cli",
      "records": [
        "Build real_held_out_pack, then run `holo fulcrum:binding-capture run --mission s04-binding-proof --pack` with P plus `--invocations 5 --idempotency-key s04-capture-A --json`; bind A to captureId and R to the returned runIds. Preserve full CLI output and the real response/telemetry correlation.",
        "Require at least one emitted attempt for positive measurement and attribution assertions. Provider quality is not fixed: derive Q, A_count and C_count from archived real emitted members and deterministic gate results. If the bounded run produces none, retain the incomplete/empty evidence and fail the positive fixture instead of injecting attempts, extending an unbounded loop or skipping.",
        "Capture all raw responses, source hashes and typed attempt payloads through the product show command. Use a separate read-only SQL connection for independent identity/count and immutability assertions."
      ]
    },
    "real_zero_emission": {
      "description": "A real token-limited extraction request cannot emit a complete structured claim; its invocation must survive as audit history.",
      "seed_method": "cli",
      "records": [
        "Pin the same five real source IDs with label s04-one-token and `--max-output-tokens 1`; this creates a different settings digest. Run the real capture producer once with `--invocations 1 --idempotency-key s04-empty-audit --json` and keep its exit code and captureId.",
        "Inspect rawOutput and require that it contains no complete emitted claim array members. A valid empty array, empty content, or truncated/unparseable output is retained with the actual terminal status, telemetryId and response digest. Never replace provider output or configure a fake endpoint."
      ]
    }
  }
}
-->
</details>

## Recorded assumptions (review cycle 6, ratified by driver)

1. **Cycle-0 attribution is derived and committed on the first `fulcrum:binding-attribution` read** of a completed capture, not inside FUL-PLAT-028's own capture-commit transaction (that transaction lives in `binding-capture.ts`, outside this task's write scope). The continued-cycle path IS same-transaction. Practical materialization relies on FUL-PLAT-013 reading cycle 0 before rebinding. Follow-up (non-blocking): move cycle-0 derivation into the capture commit transaction.
2. The older `mission/runtime.ts` executor pipeline (research-assay/research-challenge templates) is intentionally unattributed by this task — all AC scenarios drive the binding-capture CLI as the first Fulcrum cycle.
3. The lane test's beforeAll hook timeout is 16_200_000ms (270 min), raised from 90 min after real-fleet timing; handoff summary said 90 — code wins.
