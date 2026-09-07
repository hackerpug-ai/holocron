# Task FUL-PLAT-025: Measure a pinned binding pack without model calls

> Sprint: [Sprint 04](./SPRINT.md)
> Status: Backlog
> Type: FEATURE
> Priority: P1
> Points: 2
> Assignee: mastra-implementer
> Reviewer: mastra-reviewer
> Proposed By: mastra-planner
> Remediated By: mastra-implementer
> TDD Mode: red_first
> RED_GREEN_REQUIRED: yes

## What this does

Implement a database-only capture loader, pure ratio/comparability kernel and binding-measure CLI for subsequent domain metrics.

## Why

UC-LIS-03 prohibits using a model to grade a model; historical measurement must be repeatable from the immutable evidence ledger.

## How to verify

- `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL` — Every task-owned assertion runs against real CLI/PostgreSQL state and its required real fleet evidence; save the first red and passing output. No mocks or skip switches.
- `pnpm typecheck` — Exit 0; the new typed command, persistence and consumer boundaries compile.
- `pnpm biome check --no-errors-on-unmatched packages/platform/src/fulcrum tests/sprint-04` — Exit 0 for touched producer/consumer code and sprint-owned tests; do not bypass commit hooks.

## Scope

- packages/platform/src/fulcrum/binding-measure.ts
- packages/platform/src/cli/commands/fulcrum-binding-measure.ts
- packages/platform/src/cli/holo.ts
- tests/sprint-04/fulcrum-measurement-no-model-call.test.ts

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

## Background

```json
{
  "problem": "No database-only measurement surface validates capture integrity and supplies shared arithmetic to metric consumers.",
  "why": "UC-LIS-03 prohibits using a model to grade a model; historical measurement must be repeatable from the immutable evidence ledger.",
  "current": "028 introduces the real capture producer. Existing manifest probes and generic scoring functions are not a binding-measurement API.",
  "desired": "A separate import boundary loads validated immutable captures from PostgreSQL, calculates only shared raw counts/ratios and compares pinned inputs without resolving or calling inference."
}
```

## Specification

Implement a database-only capture loader, pure ratio/comparability kernel and binding-measure CLI for subsequent domain metrics.

Re-reading a real nonempty capture produces the same input digest and raw counts without any model request or ledger mutation, and invalid/missing/comparison inputs fail with typed errors.

## Critical constraints

- MUST load only actual persisted capture rows through a read-only transaction and validate schema/hash consistency.
- NEVER import or call inference, role resolution, model SDKs, judges, embedding or provider health in the measurement path, including its CLI registration branch.
- MUST expose raw integer numerator/denominator and rate:null with insufficient_n below a required floor or at zero denominator.
- MUST reject incomparable pack/settings/source digests and incomplete captures for A/B comparison; do not repair data or call capture automatically.
- STRICTLY leave ASSAY row selection to 022, CHALLENGE selection to 023 and later-disconfirm selection to 024. No plugin registry, fake future metric fields or duplicate domain formulas.

## Acceptance criteria

### AC-1: Measurement performs no model request [PRIMARY]

GIVEN: A real nonempty capture A is already durable before measurement starts.

WHEN: The operator measures it twice in a separately observed CLI process.

THEN: Both outputs have the same inputDigest and real counts, the process contacts only PostgreSQL, and it writes no new capture/attempt/inference rows.

TDD_STATE: none

PRIMARY: `true`

FLOW_REF: `FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`

TEST_FILE: `tests/sprint-04/fulcrum-measurement-no-model-call.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-PLAT-025-1",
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
          "Snapshot row IDs for A and start passive process-scoped network observation for the child CLI.",
          "Run `holo fulcrum:binding-measure` with A and `--json` twice, collecting stdout, attempted network destinations, executable module imports and a read-only SQL count before/after."
        ]
      },
      "end_state": {
        "must_observe": [
          "`counts.assayEmitted + counts.challengeEmitted > 0` and counts equal the actual immutable attempts.",
          "`first.inputDigest = second.inputDigest = capture.captureDigest`; A and its attempt/telemetry row sets are unchanged.",
          "The observed child makes `0` inference HTTP requests and its only network destination is the actual PostgreSQL endpoint; the transitive command graph has `0` inference/model SDK construction paths."
        ],
        "must_not_observe": [
          "A requested fleet/judge/embed role, any provider/health HTTP request, or any new capture caused by measurement.",
          "A static output disconnected from the nonempty PostgreSQL capture.",
          "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The reader secretly calls inference without telemetry.",
      "The CLI returns canned counts or reads a disconnected substitute for PostgreSQL.",
      "The real operation is omitted, replaced by a no-op, or returns the same static result for different inputs."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-2: Ratios enforce floors without inventing a rate

GIVEN: The ratio kernel is used by a real measurement command and receives explicit integer count values.

WHEN: The domain-independent arithmetic is exercised at positive, below-floor, zero and invalid bounds.

THEN: 17/20 returns measured rate 0.85 while insufficient denominators preserve counts and return rate:null; invalid counts fail instead of being clamped.

TDD_STATE: none

PRIMARY: `false`

FLOW_REF: `FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`

TEST_FILE: `tests/sprint-04/fulcrum-measurement-no-model-call.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-PLAT-025-2",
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
          "Run the real binding-measure command for A to prove its persisted input connection.",
          "Call the exported pure `ratioFromCounts` with numerator=17, denominator=20, minimumAttempts=20, sourceCount=5, minimumSources=5; also with 16/19, 0/0, sourceCount=4 and numerator=21 denominator=20."
        ]
      },
      "end_state": {
        "must_observe": [
          "The 17/20 case returns `state=measured`, `rate=0.85`, `numerator=17`, `denominator=20`, `sourceCount=5`.",
          "The 16/19, 0/0 and four-source cases return literal `insufficient_n` and `rate=null` while retaining their input counts.",
          "The 21/20 and fractional/negative-count inputs throw literal `FULCRUM_METRIC_COUNTS_INVALID`."
        ],
        "must_not_observe": [
          "A claimed `rate=0` for the zero-denominator case or a measured state below either required floor.",
          "The same constant result for all arithmetic inputs.",
          "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The pure function returns a constant, divides by zero or substitutes 0% for insufficient evidence.",
      "The metric kernel accepts impossible counts.",
      "The real operation is omitted, replaced by a no-op, or returns the same static result for different inputs."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-3: Comparison refuses a different pinned input

GIVEN: A and a second actual capture from the one-token settings pack exist.

WHEN: The operator asks to compare those output-bound IDs.

THEN: The command rejects unequal pack/settings identity with FULCRUM_CAPTURE_INCOMPARABLE and preserves the nonempty A measurement.

TDD_STATE: none

PRIMARY: `false`

FLOW_REF: `FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`

TEST_FILE: `tests/sprint-04/fulcrum-measurement-no-model-call.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-PLAT-025-3",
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
          "Create real_zero_emission and bind B to its durable captureId; then run `holo fulcrum:binding-measure` with A and `--compare` B and `--json`.",
          "Measure A alone again and compare its digest/counts with the first result."
        ]
      },
      "end_state": {
        "must_observe": [
          "Nonzero exit and literal `FULCRUM_CAPTURE_INCOMPARABLE` naming the mismatched pack/settings or incomplete capture.",
          "The subsequent A-only output retains `counts.assayEmitted + counts.challengeEmitted > 0` and the same `inputDigest`."
        ],
        "must_not_observe": [
          "An A/B rate or pooled denominator emitted for unequal pinned evidence.",
          "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The comparison ignores pack/settings hashes or averages unrelated captures.",
      "A rejected comparison mutates historical rows.",
      "The real operation is omitted, replaced by a no-op, or returns the same static result for different inputs."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-4: Missing capture fails without automatic collection

GIVEN: A real capture A exists and the all-zero UUID has no capture record.

WHEN: The operator measures each ID through the same CLI entrypoint.

THEN: A produces its real nonempty counts; the missing UUID returns FULCRUM_CAPTURE_NOT_FOUND with no model call or new capture.

TDD_STATE: none

PRIMARY: `false`

FLOW_REF: `FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`

TEST_FILE: `tests/sprint-04/fulcrum-measurement-no-model-call.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-PLAT-025-4",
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
          "Run `holo fulcrum:binding-measure` with A and `--json`, then run `holo fulcrum:binding-measure 00000000-0000-0000-0000-000000000000 --json`.",
          "Observe both child processes and read the unchanged capture row set."
        ]
      },
      "end_state": {
        "must_observe": [
          "The real A output has its actual nonempty `captureId` and `counts.assayEmitted + counts.challengeEmitted > 0`.",
          "The missing ID exits nonzero with literal `FULCRUM_CAPTURE_NOT_FOUND`; new capture count and provider request count both equal `0`."
        ],
        "must_not_observe": [
          "Missing capture represented by an empty success object, fabricated zero-quality score, or automatic capture/inference.",
          "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The reader defaults unknown IDs to an empty successful capture.",
      "A miss triggers a hidden real model collection or returns a cached unrelated capture.",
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
| TC-1 | Both outputs have the same inputDigest and real counts, the process contacts only PostgreSQL, and it writes no new capture/attempt/inference rows. | AC-1 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL` |
| TC-2 | 17/20 returns measured rate 0.85 while insufficient denominators preserve counts and return rate:null; invalid counts fail instead of being clamped. | AC-2 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL` |
| TC-3 | The command rejects unequal pack/settings identity with FULCRUM_CAPTURE_INCOMPARABLE and preserves the nonempty A measurement. | AC-3 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL` |
| TC-4 | A produces its real nonempty counts; the missing UUID returns FULCRUM_CAPTURE_NOT_FOUND with no model call or new capture. | AC-4 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL` |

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

- packages/platform/src/fulcrum/gate/verify-quote.ts:1-100 — Pure deterministic gate style
- packages/platform/src/fulcrum/rescore.ts:1-130 — Separate already-read data and pure calculation
- packages/platform/src/mission/canonical-json.ts:1-110 — Canonical hash serialization
- packages/platform/src/cli/holo.ts:7682-7730 — Lazy command registration
- .spec/prds/fulcrum/09-technical-requirements/00-architecture-decisions.md:155-170 — No model in deterministic metric oracle

## Guardrails

WRITE-ALLOWED:

- packages/platform/src/fulcrum/binding-measure.ts
- packages/platform/src/cli/commands/fulcrum-binding-measure.ts
- packages/platform/src/cli/holo.ts
- tests/sprint-04/fulcrum-measurement-no-model-call.test.ts

WRITE-PROHIBITED:

- packages/platform/src/inference/
- packages/platform/src/fulcrum/binding-capture.ts
- packages/platform/src/db/schema/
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
    "ADR-008",
    ".spec/prds/fulcrum/10-e2e-testing-criteria.md:T-LIS-012"
  ],
  "pattern": "Read and validate one immutable capture, then pass typed values to pure arithmetic; CLI command modules dynamically import only this reader.",
  "pattern_source": "packages/platform/src/fulcrum/gate/verify-quote.ts; packages/platform/src/mission/canonical-json.ts",
  "anti_pattern": "Import the capture runner to read a snapshot, resolve a fleet role for display, populate future metric fields with constants, or grade outcome text with a model.",
  "implementation_steps": [
    "Implement loadBindingMeasurementInput as a read-only Postgres transaction that reconstructs the capture from its related immutable rows and validates schemaVersion, IDs, digests, ordinal uniqueness and raw-count reconciliation. Missing ID gives FULCRUM_CAPTURE_NOT_FOUND; malformed persisted integrity gives FULCRUM_CAPTURE_INVALID.",
    "Implement ratioFromCounts and assertComparableBindings as pure exported functions. Ratios are unrounded fractions in [0,1]; formatting belongs to the consumer. Preserve numerator/denominator when insufficient. Reject invalid integers, numerator>denominator, source floors not met and missing sourceCount when required.",
    "Implement binding-measure CLI with its exact raw result and optional --compare flag. The loader imports schemas/types only from binding-contract; it never imports binding-capture/runtime/inference. Do not add blank assay/challenge/laterDisconfirm objects; later tasks own real extensions.",
    "Use actual captures to verify read-only repeatability and independent counts. Run the CLI in a child process under passive process-scoped network observation and inspect its executable import graph; capture all attempted destinations, allowing only the selected PostgreSQL endpoint. Also verify zero newly correlated inference telemetry rows. Do not disable network, stop services or rely only on telemetry absence. A static transitive import scan rejects model/provider construction in this command path.",
    "Test the pure ratio kernel with ordinary numeric inputs as direct computation tests inside the integration flow, while the same flow verifies real CLI/Postgres consumption. Numeric arithmetic inputs are not mocked database or provider responses."
  ]
}
```

## Agent instructions

For each AC, write the real integration or end-to-end test first. Record its failing output at the product surface. Implement the behavior, rerun the exact verify command, and retain the resulting evidence. Refactor only while that proof stays green. Never substitute mocks, injected product results, runtime skips, or successful no-ops for the required dependency.

## Orchestrator verification protocol

Independently run the task-local verification gates and inspect their captured product results. Run the governed surface and cold-boot checks on the actual tests. Require exact flow ownership and matching human and machine proof fields. After integration, replay the named journey. Planning validation alone does not prove implemented behavior.

## Agent assignment

Implementer: mastra-implementer. Mastra implementer can isolate the PostgreSQL consumer and CLI dependency graph from model/runtime code; the reviewer checks arithmetic and real process network/request evidence.

Reviewer: mastra-reviewer.

## Evidence gates

- tests: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL` — Every task-owned assertion runs against real CLI/PostgreSQL state and its required real fleet evidence; save the first red and passing output. No mocks or skip switches.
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
    "FUL-PLAT-028"
  ],
  "blocks": [
    "FUL-PLAT-026",
    "FUL-PLAT-022",
    "FUL-PLAT-023",
    "FUL-PLAT-024",
    "FUL-PLAT-027"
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
    "loadBindingMeasurementInput",
    "ratioFromCounts",
    "assertComparableBindings",
    "database-only binding-measure CLI"
  ],
  "consumes": [
    "BindingCaptureV1 and immutable PostgreSQL rows from FUL-PLAT-028"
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
  "The zero-model proof uses passive process observation plus the executable dependency graph and real DB evidence; it never disconnects the host or changes fleet settings.",
  "Domain floor selection and row deduplication are intentionally implemented in 022/023/024, using this complete arithmetic primitive. This task does not expose placeholder implementations of those metrics."
]
```

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-PLAT-025",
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
      "description": "GIVEN A real nonempty capture A is already durable before measurement starts. WHEN The operator measures it twice in a separately observed CLI process. THEN Both outputs have the same inputDigest and real counts, the process contacts only PostgreSQL, and it writes no new capture/attempt/inference rows.",
      "maps_to_ac": null,
      "primary": true,
      "flow_ref": "FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
      "test_file": "tests/sprint-04/fulcrum-measurement-no-model-call.test.ts",
      "test_function": "FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
      "test_tier": "integration",
      "verification_service": "real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "scenario": {
        "id": "SC-FUL-PLAT-025-1",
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
                "Snapshot row IDs for A and start passive process-scoped network observation for the child CLI.",
                "Run `holo fulcrum:binding-measure` with A and `--json` twice, collecting stdout, attempted network destinations, executable module imports and a read-only SQL count before/after."
              ]
            },
            "end_state": {
              "must_observe": [
                "`counts.assayEmitted + counts.challengeEmitted > 0` and counts equal the actual immutable attempts.",
                "`first.inputDigest = second.inputDigest = capture.captureDigest`; A and its attempt/telemetry row sets are unchanged.",
                "The observed child makes `0` inference HTTP requests and its only network destination is the actual PostgreSQL endpoint; the transitive command graph has `0` inference/model SDK construction paths."
              ],
              "must_not_observe": [
                "A requested fleet/judge/embed role, any provider/health HTTP request, or any new capture caused by measurement.",
                "A static output disconnected from the nonempty PostgreSQL capture.",
                "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The reader secretly calls inference without telemetry.",
            "The CLI returns canned counts or reads a disconnected substitute for PostgreSQL.",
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
      "description": "GIVEN The ratio kernel is used by a real measurement command and receives explicit integer count values. WHEN The domain-independent arithmetic is exercised at positive, below-floor, zero and invalid bounds. THEN 17/20 returns measured rate 0.85 while insufficient denominators preserve counts and return rate:null; invalid counts fail instead of being clamped.",
      "maps_to_ac": null,
      "primary": false,
      "flow_ref": "FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
      "test_file": "tests/sprint-04/fulcrum-measurement-no-model-call.test.ts",
      "test_function": "FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
      "test_tier": "integration",
      "verification_service": "real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "scenario": {
        "id": "SC-FUL-PLAT-025-2",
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
                "Run the real binding-measure command for A to prove its persisted input connection.",
                "Call the exported pure `ratioFromCounts` with numerator=17, denominator=20, minimumAttempts=20, sourceCount=5, minimumSources=5; also with 16/19, 0/0, sourceCount=4 and numerator=21 denominator=20."
              ]
            },
            "end_state": {
              "must_observe": [
                "The 17/20 case returns `state=measured`, `rate=0.85`, `numerator=17`, `denominator=20`, `sourceCount=5`.",
                "The 16/19, 0/0 and four-source cases return literal `insufficient_n` and `rate=null` while retaining their input counts.",
                "The 21/20 and fractional/negative-count inputs throw literal `FULCRUM_METRIC_COUNTS_INVALID`."
              ],
              "must_not_observe": [
                "A claimed `rate=0` for the zero-denominator case or a measured state below either required floor.",
                "The same constant result for all arithmetic inputs.",
                "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The pure function returns a constant, divides by zero or substitutes 0% for insufficient evidence.",
            "The metric kernel accepts impossible counts.",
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
      "description": "GIVEN A and a second actual capture from the one-token settings pack exist. WHEN The operator asks to compare those output-bound IDs. THEN The command rejects unequal pack/settings identity with FULCRUM_CAPTURE_INCOMPARABLE and preserves the nonempty A measurement.",
      "maps_to_ac": null,
      "primary": false,
      "flow_ref": "FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
      "test_file": "tests/sprint-04/fulcrum-measurement-no-model-call.test.ts",
      "test_function": "FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
      "test_tier": "integration",
      "verification_service": "real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "scenario": {
        "id": "SC-FUL-PLAT-025-3",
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
                "Create real_zero_emission and bind B to its durable captureId; then run `holo fulcrum:binding-measure` with A and `--compare` B and `--json`.",
                "Measure A alone again and compare its digest/counts with the first result."
              ]
            },
            "end_state": {
              "must_observe": [
                "Nonzero exit and literal `FULCRUM_CAPTURE_INCOMPARABLE` naming the mismatched pack/settings or incomplete capture.",
                "The subsequent A-only output retains `counts.assayEmitted + counts.challengeEmitted > 0` and the same `inputDigest`."
              ],
              "must_not_observe": [
                "An A/B rate or pooled denominator emitted for unequal pinned evidence.",
                "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The comparison ignores pack/settings hashes or averages unrelated captures.",
            "A rejected comparison mutates historical rows.",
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
      "description": "GIVEN A real capture A exists and the all-zero UUID has no capture record. WHEN The operator measures each ID through the same CLI entrypoint. THEN A produces its real nonempty counts; the missing UUID returns FULCRUM_CAPTURE_NOT_FOUND with no model call or new capture.",
      "maps_to_ac": null,
      "primary": false,
      "flow_ref": "FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
      "test_file": "tests/sprint-04/fulcrum-measurement-no-model-call.test.ts",
      "test_function": "FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
      "test_tier": "integration",
      "verification_service": "real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "scenario": {
        "id": "SC-FUL-PLAT-025-4",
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
                "Run `holo fulcrum:binding-measure` with A and `--json`, then run `holo fulcrum:binding-measure 00000000-0000-0000-0000-000000000000 --json`.",
                "Observe both child processes and read the unchanged capture row set."
              ]
            },
            "end_state": {
              "must_observe": [
                "The real A output has its actual nonempty `captureId` and `counts.assayEmitted + counts.challengeEmitted > 0`.",
                "The missing ID exits nonzero with literal `FULCRUM_CAPTURE_NOT_FOUND`; new capture count and provider request count both equal `0`."
              ],
              "must_not_observe": [
                "Missing capture represented by an empty success object, fabricated zero-quality score, or automatic capture/inference.",
                "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The reader defaults unknown IDs to an empty successful capture.",
            "A miss triggers a hidden real model collection or returns a cached unrelated capture.",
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
      "description": "Both outputs have the same inputDigest and real counts, the process contacts only PostgreSQL, and it writes no new capture/attempt/inference rows.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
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
      "description": "17/20 returns measured rate 0.85 while insufficient denominators preserve counts and return rate:null; invalid counts fail instead of being clamped.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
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
      "description": "The command rejects unequal pack/settings identity with FULCRUM_CAPTURE_INCOMPARABLE and preserves the nonempty A measurement.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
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
      "description": "A produces its real nonempty counts; the missing UUID returns FULCRUM_CAPTURE_NOT_FOUND with no model call or new capture.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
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
