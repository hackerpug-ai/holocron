# Task FUL-PLAT-023: Compute CHALLENGE refuting-claim measurements with the denominator floor

> Sprint: [Sprint 04](./SPRINT.md)
> Status: ✅ Completed

Commit: 054bd15e70d60607bb59428e405b0d9d29ec73b0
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

Add a pure CHALLENGE refuter gate-pass metric to the binding measurement API and real CLI.

## Why

UC-LIS-03 requires at least ten refuters and the same real deterministic gate for admitted and rejected attempts.

## How to verify

- `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-challenge-floor.test.ts -t FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR` — All task-owned cases pass on actual CLI/PostgreSQL/capture evidence; save first red and passing output. No synthetic outcomes, mocks or skipped cases.
- `pnpm typecheck` — Exit 0; shared typed measurement and CLI contracts compile.
- `pnpm biome check --no-errors-on-unmatched packages/platform/src/fulcrum tests/sprint-04` — Exit 0 for the touched metric and sprint test code; normal commit hooks remain enabled.

## Scope

- packages/platform/src/fulcrum/binding-challenge-metric.ts
- packages/platform/src/fulcrum/binding-measure.ts
- packages/platform/src/cli/commands/fulcrum-binding-measure.ts
- tests/sprint-04/fulcrum-challenge-floor.test.ts

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

## Background

```json
{
  "problem": "Actual captured refuters have no operator-visible denominator-aware admission rate.",
  "why": "UC-LIS-03 requires at least ten refuters and the same real deterministic gate for admitted and rejected attempts.",
  "current": "028 persists refuting members and admission results; 025 and 022 provide the read-only measurement framework.",
  "desired": "The command reports challenge.numerator/denominator/rate with correct below-floor state and preserved binding attribution, without new model calls."
}
```

## Specification

Add a pure CHALLENGE refuter gate-pass metric to the binding measurement API and real CLI.

The real capture produces a challenge metric whose numerator, denominator and fraction match independently read emitted refuter/gate records; rejected and zero-output outcomes stay honest.

## Critical constraints

- MUST denominator-count every emitted CHALLENGE refuting_claim member, including malformed and rejected members, exactly once by stable attemptId.
- MUST numerator-count only those actual refuting attempts whose deterministic persisted gate outcome is admitted and whose claim has refute polarity; supporting claims and queued questions do not enter this metric.
- MUST require at least ten emitted refuter attempts. Below ten or zero gives insufficient_n and rate:null with raw counts retained.
- NEVER count invocations, supporting retrieval claims, later question outcomes or duplicate join rows as refuter attempts; do not call a model in the measurement path.
- STRICTLY retain origin binding and capture/input digest and reject contradictory claim/attempt admission evidence.

## Acceptance criteria

### AC-1: Above-floor CHALLENGE rate matches actual admission [PRIMARY]

GIVEN: A contains at least ten actual emitted CHALLENGE refuters with recorded deterministic gate decisions.

WHEN: The operator measures A and independently joins the emitted records to their frozen admission evidence.

THEN: challenge is measured; denominator equals all emitted refuters and numerator/rate equal gate-admitted refuters divided by that denominator.

TDD_STATE: none

PRIMARY: `true`

FLOW_REF: `FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR`

TEST_FILE: `tests/sprint-04/fulcrum-challenge-floor.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-challenge-floor.test.ts -t FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-PLAT-023-1",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-1",
  "primary": true,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
  "cases": [
    {
      "start_ref": "real_metric_sample",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Run `holo fulcrum:binding-measure` A `--json`.",
          "Independently enumerate actual CHALLENGE refuting_claim member IDs as D, and count captured admitted refuting gate decisions as G."
        ]
      },
      "end_state": {
        "must_observe": [
          "`challenge.denominator = D`, `D >= 10`, and `challenge.state = measured`.",
          "`challenge.numerator = G`, `challenge.rate = G / D`, and returned `bindingId` and `inputDigest` match A."
        ],
        "must_not_observe": [
          "Supporting claims, ASSAY attempts, kill-question count or invocation count substituted for emitted refuter count.",
          "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The selector includes the wrong stage/kind or computes a constant percentage.",
      "The operation is omitted, replaced with a no-op or disconnected store, or returns a static constant for different inputs."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-2: Nine refuters cannot produce a measured rate

GIVEN: The real sample supplies at least ten actual emitted refuters.

WHEN: The pure selector receives ten then nine actual member records while the integration flow also reads the full capture through the CLI.

THEN: Ten refuters can be measured; nine retain numerator/denominator but return insufficient_n and rate:null.

TDD_STATE: none

PRIMARY: `false`

FLOW_REF: `FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR`

TEST_FILE: `tests/sprint-04/fulcrum-challenge-floor.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-challenge-floor.test.ts -t FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-PLAT-023-2",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-2",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
  "cases": [
    {
      "start_ref": "real_metric_sample",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Measure A through the real command.",
          "Call measureChallengeRefuters with the first ten actual refuter members and their real invocation/claim records, then the first nine unchanged members. Do not write subset captures or substitute database results."
        ]
      },
      "end_state": {
        "must_observe": [
          "The ten-member case returns `denominator=10`, `state=measured` and the actual G10/10 fraction.",
          "The nine-member case returns `denominator=9`, literal `insufficient_n` and `rate=null` with its independently counted numerator G9."
        ],
        "must_not_observe": [
          "A measured 100% for one or nine refuters, or denominator inferred from requested invocation budget.",
          "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The threshold is ignored, off by one or applied to calls instead of refuters.",
      "The operation is omitted, replaced with a no-op or disconnected store, or returns a static constant for different inputs."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-3: Rejected refuters remain in the denominator

GIVEN: A strict-tier real capture emits refuters and the actual admission gate rejects their grade.

WHEN: The operator measures the strict capture through the same production command.

THEN: All actual rejected refuters remain counted; a rejected refuter contributes zero to the numerator even if its quote verifies.

TDD_STATE: none

PRIMARY: `false`

FLOW_REF: `FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR`

TEST_FILE: `tests/sprint-04/fulcrum-challenge-floor.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-challenge-floor.test.ts -t FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-PLAT-023-3",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-3",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
  "cases": [
    {
      "start_ref": "real_strict_gate_capture",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Read actual strict capture S and independently count emitted refuters D, requiring D>=10 and actual grade_below_floor rejection evidence.",
          "Run `holo fulcrum:binding-measure` S `--json`; compare with the independently counted captured outcomes."
        ]
      },
      "end_state": {
        "must_observe": [
          "`challenge.denominator = D`, `D >= 10`, `challenge.state = measured`, and `challenge.numerator = 0` for the declared zero-tier/grade-one gate.",
          "`challenge.rate = 0` is an actual measured zero over D real attempts, and rejected member IDs remain in the capture."
        ],
        "must_not_observe": [
          "Rejected members deleted to make a smaller favorable denominator or quoteVerified substituted for admitted.",
          "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "Rejections are removed or quote verification is mistaken for full gate admission.",
      "The operation is omitted, replaced with a no-op or disconnected store, or returns a static constant for different inputs."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-4: No emitted refuters remain insufficient

GIVEN: The one-token real capture has no emitted refuters and the real metric sample has at least ten.

WHEN: The operator measures both through the command.

THEN: Zero refuters yield denominator 0/rate:null/insufficient_n with invocation audit intact, while the positive sample remains measured.

TDD_STATE: none

PRIMARY: `false`

FLOW_REF: `FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR`

TEST_FILE: `tests/sprint-04/fulcrum-challenge-floor.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-challenge-floor.test.ts -t FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-PLAT-023-4",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-4",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
  "cases": [
    {
      "start_ref": "real_zero_emission",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Read Z and its actual response audit, then run `holo fulcrum:binding-measure` Z `--json`."
        ]
      },
      "end_state": {
        "must_observe": [
          "`challenge.denominator = 0`, `challenge.numerator = 0`, `challenge.rate = null`, literal `insufficient_n`, and the real invocation audit is still present."
        ],
        "must_not_observe": [
          "A fabricated successful refuter, invocation-as-refuter denominator or reported 0% quality for no sample.",
          "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
        ]
      }
    },
    {
      "start_ref": "real_metric_sample",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Run `holo fulcrum:binding-measure` A `--json` after Z."
        ]
      },
      "end_state": {
        "must_observe": [
          "`challenge.denominator >= 10` and `challenge.state = measured` still reflect actual A members."
        ],
        "must_not_observe": [
          "A static empty metric for every capture.",
          "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The code turns zero emissions into one attempted refuter or always returns the empty state.",
      "The operation is omitted, replaced with a no-op or disconnected store, or returns a static constant for different inputs."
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
| TC-1 | challenge is measured; denominator equals all emitted refuters and numerator/rate equal gate-admitted refuters divided by that denominator. | AC-1 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-challenge-floor.test.ts -t FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR` |
| TC-2 | Ten refuters can be measured; nine retain numerator/denominator but return insufficient_n and rate:null. | AC-2 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-challenge-floor.test.ts -t FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR` |
| TC-3 | All actual rejected refuters remain counted; a rejected refuter contributes zero to the numerator even if its quote verifies. | AC-3 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-challenge-floor.test.ts -t FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR` |
| TC-4 | Zero refuters yield denominator 0/rate:null/insufficient_n with invocation audit intact, while the positive sample remains measured. | AC-4 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-challenge-floor.test.ts -t FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR` |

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
  },
  "real_metric_sample": {
    "description": "A bounded real source-pack capture with observed, independently counted claim/refuter emissions; no assumed quality rate.",
    "seed_method": "cli",
    "records": [
      "Build real_held_out_pack through the production source import and mission-apply commands in the isolated PostgreSQL namespace. Run `holo fulcrum:binding-capture run --mission s04-binding-proof --pack` with output-bound P plus `--invocations 20 --idempotency-key s04-metric-sample --json`; bind A to captureId.",
      "This single bounded request may execute at most 20 ASSAY/CHALLENGE pairs. Inspect actual archived output and require at least 20 extracted-claim members and 10 emitted refuter members for above-floor cases. Never turn the invocation budget into a claim count, add outcome rows, predict model pass rates, or retry indefinitely. Failure to reach the fixture floor is a real recorded failure, not a skip.",
      "Independently parse actual emitted members and their stable invocation/ordinal IDs. Read immutable source bodies and actual admission decisions through a separate read-only SQL connection. Save the observed attempt sets, including every schema/admission rejection, before invoking the metric CLI."
    ]
  },
  "real_strict_gate_capture": {
    "description": "A second real capture under an operator-declared rejecting source tier; rejection is produced by the real admission gate.",
    "seed_method": "cli",
    "records": [
      "Compile an isolated mission variant s04-strict-gate from the same real contract, setting the local.repo source tier to 0 and the evidence component gradeFloor to 1. Apply it with `holo fulcrum:mission-apply`; import the same five actual source files into a new versioned pack for that mission.",
      "Run the real capture producer with --invocations 20 and a unique s04-strict-gate idempotency key. Require actual emitted claims/refuters and derive their counts from raw responses. Valid emitted claims must receive actual grade_below_floor decisions; never seed a rejected/admitted status directly.",
      "The strict-gate pack has a different mission/settings digest and must not be pooled with A. This fixture proves rejection accounting and the difference between quote verification and admission; it is not a comparable A/B quality score."
    ]
  },
  "real_question_cohort": {
    "description": "At least ten actual queued kill-question IDs emitted by the real capture producer with frozen origin binding and candidate lineage.",
    "seed_method": "cli",
    "records": [
      "Build real_metric_sample and read A via `holo fulcrum:binding-capture show` with --json. Require at least 10 distinct queuedQuestions.questionId values tied to real candidateId, originRunId, originInvocationId and originBindingId; bind Q to an unanswered question from this observed set.",
      "Record the canonical queue rows before follow-up. Do not duplicate one question to reach ten, edit candidate metadata to add questions, or create metric outcome rows. If the bounded producer emits fewer than ten actual distinct questions, preserve the measured shortfall and fail the above-floor fixture.",
      "Use the real product lineage IDs and original pack P for later retrieval. Choose the test question from actual queued output; no fixed model wording or invented expected success is inserted."
    ]
  },
  "real_later_answer": {
    "description": "A real queued question is retrieved and challenged in a later run, then admitted by the actual deterministic gate.",
    "seed_method": "cli",
    "records": [
      "Start from real_question_cohort. Run the new owned extension `holo fulcrum:binding-capture run --mission s04-binding-proof --pack` P `--question` Q `--invocations 1 --idempotency-key s04-followup-Q --json`. The command reads the actual queued question/candidate, retrieves from pinned source bytes, and runs the same real extraction/challenge/admission producer in a later run.",
      "Require an actual later emitted refuting claim for Q whose stored decision has passesGate=true and status=admitted, with laterRunId different from originRunId and admittedAt after queuedAt. Bind L and CLAIM to the returned actual later capture and claim IDs. If no real admitted refute occurs, retain failure evidence; never insert one, change polarity/status, replay a canned answer or report a pass.",
      "Keep A, P, Q, L, CLAIM, both bindings, raw response digests, gate version and source hash in the evidence bundle. The original cohort is immutable; later outcomes are append-only linked events. Use the same original source pack for this proof so a later answer cannot silently change the held-out evidence."
    ]
  }
}
```

## Reading list

- packages/platform/src/fulcrum/gate/admission.ts:100-180 — Actual deterministic gate semantics
- packages/platform/src/fulcrum/admission-writer.ts:84-167 — Persisted admitted/rejected outcome
- packages/platform/src/db/schema/evidence.ts:102-151 — Claim polarity and gate columns
- .spec/prds/fulcrum/04-uc-lis.md:50-62 — Ten-refuter floor

## Guardrails

WRITE-ALLOWED:

- packages/platform/src/fulcrum/binding-challenge-metric.ts
- packages/platform/src/fulcrum/binding-measure.ts
- packages/platform/src/cli/commands/fulcrum-binding-measure.ts
- tests/sprint-04/fulcrum-challenge-floor.test.ts

WRITE-PROHIBITED:

- packages/platform/src/inference/
- packages/platform/src/mission/
- packages/platform/src/db/schema/
- packages/platform/src/fulcrum/binding-capture.ts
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
    ".spec/prds/fulcrum/10-e2e-testing-criteria.md:T-LIS-011",
    "packages/platform/src/fulcrum/gate/admission.ts"
  ],
  "pattern": "Pure refuter-only row selection and admission reconciliation over the immutable capture, followed by ratioFromCounts.",
  "pattern_source": "packages/platform/src/fulcrum/admission-writer.ts:evaluateAndRecordAdmission; FUL-PLAT-025:ratioFromCounts",
  "anti_pattern": "Use quote pass as gate pass, drop rejected refuters, count supporting claims/kill questions, or fabricate ten response records in a fixture.",
  "implementation_steps": [
    "Export measureChallengeRefuters(input:{attempts,invocations,claims,bindingId,captureId,inputDigest}) returning {metric:\"challenge_refuting_gate_pass\",bindingId,captureId,inputDigest,state,numerator,denominator,rate,minimumAttempts:10}. Select only CHALLENGE refuting_claim members, preserve rejected/malformed members and validate each stable ID and origin membership.",
    "Reconcile admitted=true against the actual persisted gate decision for the linked claim at capture time, including polarity=refute, status=admitted and passesGate=true. Use immutable captured gate-version/outcome evidence rather than the current reevaluated claim status; reject contradictory lineage. An invalid member with no claim row contributes one failed denominator attempt.",
    "Extend the real binding-measure result with challenge, using the shared ratio kernel and no writes/model calls. Source/settings comparability remains handled by 025; do not implement a second configurable threshold or judge.",
    "Test real CLI outcomes plus direct pure-function exact-boundary subsets of actual records (10, 9 and zero), and a real strict-tier capture whose refuters are rejected by the actual gate. Independently count emitted members and captured gate evidence rather than using the metric implementation as oracle."
  ]
}
```

## Agent instructions

For each AC, write the real integration or end-to-end test first. Record its failing output at the product surface. Implement the behavior, rerun the exact verify command, and retain the resulting evidence. Refactor only while that proof stays green. Never substitute mocks, injected product results, runtime skips, or successful no-ops for the required dependency.

## Orchestrator verification protocol

Independently run the task-local verification gates and inspect their captured product results. Run the governed surface and cold-boot checks on the actual tests. Require exact flow ownership and matching human and machine proof fields. After integration, replay the named journey. Planning validation alone does not prove implemented behavior.

## Agent assignment

Implementer: mastra-implementer. Mastra implementer owns deterministic Postgres-backed Fulcrum metrics and CLI integration; reviewer verifies actual producer/gate lineage and independent denominator accounting.

Reviewer: mastra-reviewer.

## Evidence gates

- tests: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-challenge-floor.test.ts -t FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR` — All task-owned cases pass on actual CLI/PostgreSQL/capture evidence; save first red and passing output. No synthetic outcomes, mocks or skipped cases.
- typecheck: `pnpm typecheck` — Exit 0; shared typed measurement and CLI contracts compile.
- lint: `pnpm biome check --no-errors-on-unmatched packages/platform/src/fulcrum tests/sprint-04` — Exit 0 for the touched metric and sprint test code; normal commit hooks remain enabled.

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
    "FUL-PLAT-025",
    "FUL-PLAT-026",
    "FUL-PLAT-022"
  ],
  "blocks": [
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
    "measureChallengeRefuters",
    "BindingMeasurement.challenge"
  ],
  "consumes": [
    "actual CHALLENGE emitted attempt and gate outcome records",
    "ratioFromCounts",
    "BindingMeasurement raw input and binding identity"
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
    "028 additionally owns `holo fulcrum:binding-pack import --mission M --manifest FILE --label L --max-output-tokens N --json`: strict source-artifact manifest schemaVersion=1, artifacts[{path,title,sourceUrl,sourceDomain,retrievedAt,sha256}]. Read actual UTF-8 file bytes, verify declared hashes, normalize only documented line endings, record honest source provenance and normalized hash, and insert/reuse canonical sources through binding-capture.ts before atomically pinning their IDs. Imported local artifacts use source_kind=self_sourced and self_sourced=true; never label them as fetched third-party material. Conflicting/missing files fail before a pack is committed. The manifest cannot contain claims, attempts, passesGate, quoteVerified, scores or provider outcomes. Import requires no inference/embedding or existing corpus. Existing document ingest does not currently populate normalized_text and is not assumed to satisfy this source-artifact contract."
  ]
}
```

## Notes

```json
[
  "Captured gate outcomes remain the time-of-capture oracle; later re-assay of a mutable claim must not relabel historic quality. A zero rate is legitimate only with a real above-floor denominator, unlike zero-emission insufficient_n."
]
```

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-PLAT-023",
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
      "description": "GIVEN A contains at least ten actual emitted CHALLENGE refuters with recorded deterministic gate decisions. WHEN The operator measures A and independently joins the emitted records to their frozen admission evidence. THEN challenge is measured; denominator equals all emitted refuters and numerator/rate equal gate-admitted refuters divided by that denominator.",
      "maps_to_ac": null,
      "primary": true,
      "flow_ref": "FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR",
      "test_file": "tests/sprint-04/fulcrum-challenge-floor.test.ts",
      "test_function": "FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-challenge-floor.test.ts -t FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR",
      "test_tier": "integration",
      "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "scenario": {
        "id": "SC-FUL-PLAT-023-1",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-1",
        "primary": true,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
        "cases": [
          {
            "start_ref": "real_metric_sample",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Run `holo fulcrum:binding-measure` A `--json`.",
                "Independently enumerate actual CHALLENGE refuting_claim member IDs as D, and count captured admitted refuting gate decisions as G."
              ]
            },
            "end_state": {
              "must_observe": [
                "`challenge.denominator = D`, `D >= 10`, and `challenge.state = measured`.",
                "`challenge.numerator = G`, `challenge.rate = G / D`, and returned `bindingId` and `inputDigest` match A."
              ],
              "must_not_observe": [
                "Supporting claims, ASSAY attempts, kill-question count or invocation count substituted for emitted refuter count.",
                "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The selector includes the wrong stage/kind or computes a constant percentage.",
            "The operation is omitted, replaced with a no-op or disconnected store, or returns a static constant for different inputs."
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
      "description": "GIVEN The real sample supplies at least ten actual emitted refuters. WHEN The pure selector receives ten then nine actual member records while the integration flow also reads the full capture through the CLI. THEN Ten refuters can be measured; nine retain numerator/denominator but return insufficient_n and rate:null.",
      "maps_to_ac": null,
      "primary": false,
      "flow_ref": "FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR",
      "test_file": "tests/sprint-04/fulcrum-challenge-floor.test.ts",
      "test_function": "FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-challenge-floor.test.ts -t FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR",
      "test_tier": "integration",
      "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "scenario": {
        "id": "SC-FUL-PLAT-023-2",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-2",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
        "cases": [
          {
            "start_ref": "real_metric_sample",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Measure A through the real command.",
                "Call measureChallengeRefuters with the first ten actual refuter members and their real invocation/claim records, then the first nine unchanged members. Do not write subset captures or substitute database results."
              ]
            },
            "end_state": {
              "must_observe": [
                "The ten-member case returns `denominator=10`, `state=measured` and the actual G10/10 fraction.",
                "The nine-member case returns `denominator=9`, literal `insufficient_n` and `rate=null` with its independently counted numerator G9."
              ],
              "must_not_observe": [
                "A measured 100% for one or nine refuters, or denominator inferred from requested invocation budget.",
                "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The threshold is ignored, off by one or applied to calls instead of refuters.",
            "The operation is omitted, replaced with a no-op or disconnected store, or returns a static constant for different inputs."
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
      "description": "GIVEN A strict-tier real capture emits refuters and the actual admission gate rejects their grade. WHEN The operator measures the strict capture through the same production command. THEN All actual rejected refuters remain counted; a rejected refuter contributes zero to the numerator even if its quote verifies.",
      "maps_to_ac": null,
      "primary": false,
      "flow_ref": "FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR",
      "test_file": "tests/sprint-04/fulcrum-challenge-floor.test.ts",
      "test_function": "FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-challenge-floor.test.ts -t FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR",
      "test_tier": "integration",
      "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "scenario": {
        "id": "SC-FUL-PLAT-023-3",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-3",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
        "cases": [
          {
            "start_ref": "real_strict_gate_capture",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Read actual strict capture S and independently count emitted refuters D, requiring D>=10 and actual grade_below_floor rejection evidence.",
                "Run `holo fulcrum:binding-measure` S `--json`; compare with the independently counted captured outcomes."
              ]
            },
            "end_state": {
              "must_observe": [
                "`challenge.denominator = D`, `D >= 10`, `challenge.state = measured`, and `challenge.numerator = 0` for the declared zero-tier/grade-one gate.",
                "`challenge.rate = 0` is an actual measured zero over D real attempts, and rejected member IDs remain in the capture."
              ],
              "must_not_observe": [
                "Rejected members deleted to make a smaller favorable denominator or quoteVerified substituted for admitted.",
                "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "Rejections are removed or quote verification is mistaken for full gate admission.",
            "The operation is omitted, replaced with a no-op or disconnected store, or returns a static constant for different inputs."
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
      "description": "GIVEN The one-token real capture has no emitted refuters and the real metric sample has at least ten. WHEN The operator measures both through the command. THEN Zero refuters yield denominator 0/rate:null/insufficient_n with invocation audit intact, while the positive sample remains measured.",
      "maps_to_ac": null,
      "primary": false,
      "flow_ref": "FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR",
      "test_file": "tests/sprint-04/fulcrum-challenge-floor.test.ts",
      "test_function": "FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-challenge-floor.test.ts -t FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR",
      "test_tier": "integration",
      "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "scenario": {
        "id": "SC-FUL-PLAT-023-4",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-4",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
        "cases": [
          {
            "start_ref": "real_zero_emission",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Read Z and its actual response audit, then run `holo fulcrum:binding-measure` Z `--json`."
              ]
            },
            "end_state": {
              "must_observe": [
                "`challenge.denominator = 0`, `challenge.numerator = 0`, `challenge.rate = null`, literal `insufficient_n`, and the real invocation audit is still present."
              ],
              "must_not_observe": [
                "A fabricated successful refuter, invocation-as-refuter denominator or reported 0% quality for no sample.",
                "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
              ]
            }
          },
          {
            "start_ref": "real_metric_sample",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Run `holo fulcrum:binding-measure` A `--json` after Z."
              ]
            },
            "end_state": {
              "must_observe": [
                "`challenge.denominator >= 10` and `challenge.state = measured` still reflect actual A members."
              ],
              "must_not_observe": [
                "A static empty metric for every capture.",
                "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The code turns zero emissions into one attempted refuter or always returns the empty state.",
            "The operation is omitted, replaced with a no-op or disconnected store, or returns a static constant for different inputs."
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
      "description": "challenge is measured; denominator equals all emitted refuters and numerator/rate equal gate-admitted refuters divided by that denominator.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-challenge-floor.test.ts -t FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR",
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
      "description": "Ten refuters can be measured; nine retain numerator/denominator but return insufficient_n and rate:null.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-challenge-floor.test.ts -t FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR",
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
      "description": "All actual rejected refuters remain counted; a rejected refuter contributes zero to the numerator even if its quote verifies.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-challenge-floor.test.ts -t FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR",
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
      "description": "Zero refuters yield denominator 0/rate:null/insufficient_n with invocation audit intact, while the positive sample remains measured.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-challenge-floor.test.ts -t FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR",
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
    },
    "real_metric_sample": {
      "description": "A bounded real source-pack capture with observed, independently counted claim/refuter emissions; no assumed quality rate.",
      "seed_method": "cli",
      "records": [
        "Build real_held_out_pack through the production source import and mission-apply commands in the isolated PostgreSQL namespace. Run `holo fulcrum:binding-capture run --mission s04-binding-proof --pack` with output-bound P plus `--invocations 20 --idempotency-key s04-metric-sample --json`; bind A to captureId.",
        "This single bounded request may execute at most 20 ASSAY/CHALLENGE pairs. Inspect actual archived output and require at least 20 extracted-claim members and 10 emitted refuter members for above-floor cases. Never turn the invocation budget into a claim count, add outcome rows, predict model pass rates, or retry indefinitely. Failure to reach the fixture floor is a real recorded failure, not a skip.",
        "Independently parse actual emitted members and their stable invocation/ordinal IDs. Read immutable source bodies and actual admission decisions through a separate read-only SQL connection. Save the observed attempt sets, including every schema/admission rejection, before invoking the metric CLI."
      ]
    },
    "real_strict_gate_capture": {
      "description": "A second real capture under an operator-declared rejecting source tier; rejection is produced by the real admission gate.",
      "seed_method": "cli",
      "records": [
        "Compile an isolated mission variant s04-strict-gate from the same real contract, setting the local.repo source tier to 0 and the evidence component gradeFloor to 1. Apply it with `holo fulcrum:mission-apply`; import the same five actual source files into a new versioned pack for that mission.",
        "Run the real capture producer with --invocations 20 and a unique s04-strict-gate idempotency key. Require actual emitted claims/refuters and derive their counts from raw responses. Valid emitted claims must receive actual grade_below_floor decisions; never seed a rejected/admitted status directly.",
        "The strict-gate pack has a different mission/settings digest and must not be pooled with A. This fixture proves rejection accounting and the difference between quote verification and admission; it is not a comparable A/B quality score."
      ]
    },
    "real_question_cohort": {
      "description": "At least ten actual queued kill-question IDs emitted by the real capture producer with frozen origin binding and candidate lineage.",
      "seed_method": "cli",
      "records": [
        "Build real_metric_sample and read A via `holo fulcrum:binding-capture show` with --json. Require at least 10 distinct queuedQuestions.questionId values tied to real candidateId, originRunId, originInvocationId and originBindingId; bind Q to an unanswered question from this observed set.",
        "Record the canonical queue rows before follow-up. Do not duplicate one question to reach ten, edit candidate metadata to add questions, or create metric outcome rows. If the bounded producer emits fewer than ten actual distinct questions, preserve the measured shortfall and fail the above-floor fixture.",
        "Use the real product lineage IDs and original pack P for later retrieval. Choose the test question from actual queued output; no fixed model wording or invented expected success is inserted."
      ]
    },
    "real_later_answer": {
      "description": "A real queued question is retrieved and challenged in a later run, then admitted by the actual deterministic gate.",
      "seed_method": "cli",
      "records": [
        "Start from real_question_cohort. Run the new owned extension `holo fulcrum:binding-capture run --mission s04-binding-proof --pack` P `--question` Q `--invocations 1 --idempotency-key s04-followup-Q --json`. The command reads the actual queued question/candidate, retrieves from pinned source bytes, and runs the same real extraction/challenge/admission producer in a later run.",
        "Require an actual later emitted refuting claim for Q whose stored decision has passesGate=true and status=admitted, with laterRunId different from originRunId and admittedAt after queuedAt. Bind L and CLAIM to the returned actual later capture and claim IDs. If no real admitted refute occurs, retain failure evidence; never insert one, change polarity/status, replay a canned answer or report a pass.",
        "Keep A, P, Q, L, CLAIM, both bindings, raw response digests, gate version and source hash in the evidence bundle. The original cohort is immutable; later outcomes are append-only linked events. Use the same original source pack for this proof so a later answer cannot silently change the held-out evidence."
      ]
    }
  }
}
-->
</details>

## Handoff

```json
{
  "task": "FUL-PLAT-023",
  "commit_sha": "054bd15e70d60607bb59428e405b0d9d29ec73b0",
  "done": "PROVENANCE CAVEAT: this handoff is authored post-land by a fresh mastra-implementer session on behalf of the dead original implementer (crush-driver child aa11bee355608eb55, unaddressable); every claim below was re-verified read-only from the committed artifacts, not carried from the dead session's memory. What landed, in commit 054bd15e70d60607bb59428e405b0d9d29ec73b0 (merged to main as 97ac48c2591971c1f791d91da0cf941d6f4a55d7): measureChallengeRefuters, a pure zero-I/O selector in packages/platform/src/fulcrum/binding-challenge-metric.ts (denominator = every emitted refuting_claim attempt exactly once by attemptId including rejected/malformed members; numerator only when the frozen capture-time admitted flag reconciles with the gate's own claim-row evidence polarity=refute/status=admitted/passesGate=true; contradictions throw typed FULCRUM_CAPTURE_INVALID; quoteVerified never read); loadChallengeRefutingMeasurement, a read-only Postgres reconstruction in packages/platform/src/fulcrum/binding-measure.ts; and the challenge field surfaced on every holo fulcrum:binding-measure path in packages/platform/src/cli/commands/fulcrum-binding-measure.ts — plus the 652-line real lane test tests/sprint-04/fulcrum-challenge-floor.test.ts covering all four ACs against the real CLI, isolated PostgreSQL, and actual fleet captures. Verification: RED evidence retained at .tmp/FUL-PLAT-023/cycle-1/red/vitest-red.log (module absent, suite fails); green at .tmp/FUL-PLAT-023/cycle-1/green/vitest-green.log (4/4, 10361s, GREEN_EXIT=0); wiring smoke at .tmp/FUL-PLAT-023/smoke-challenge.log (SMOKE_PASS incl. contradiction path and a 1.4s realistic-scale measured-zero repro). mastra-reviewer cycle 1 verdict (.kb-run-sprint/sprint-04-compare-a-local-model-swap-on-identical-evidence/FUL-PLAT-023/cycle-1.verdict.json) is APPROVED: all AC-1..4 and TC-1..4 satisfied, the reviewer independently reran the full real-fleet lane (4/4, 9245s, exit 0), re-sealed the RED proof as a cmd_sha-bound run_flow --expect red (exit 1, cmd_sha 686059b8), judged FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR to enact gate step 4, and confirmed typecheck/lint pass with zero stubs.",
  "deviations": [
    "AC-3 fixture mechanism: the task file's strict-gate recipe (tier-0 source + gradeFloor 1 producing grade_below_floor rejections) is structurally unreachable because packages/platform/src/fulcrum/binding-attempts.ts:18 hardcodes BINDING_ADMISSION_POLICY = { gradeFloor: 0, recencyWindowDays: 36_500 }, and that file is WRITE-PROHIBITED for this task (same constraint FUL-PLAT-022 documented). The test instead builds a strict mission whose ladder omits local.repo so the REAL gate rejects every refuter with domain_unclassified; every AC-3 observable is preserved (D>=10, numerator 0, measured rate 0, rejected rows verified persisted by independent SQL, a verified-quote-but-rejected refuter present). Documented in the test header at tests/sprint-04/fulcrum-challenge-floor.test.ts:13-28 and accepted by the reviewer as a documented deviation with root cause out of scope.",
    "Invocation-budget right-sizing: the real_metric_sample fixture recipe declares --invocations 20, but the test runs --invocations 5 (tests/sprint-04/fulcrum-challenge-floor.test.ts:292-307) on empirical grounds recorded in-line — each completed CHALLENGE invocation emits ~5 refuting members, so 5 pairs (~25 refuters) land comfortably above the 10-refuter floor, with a 14,400,000 ms timeout and no retry loop per the fixture's own no-quota/no-retry contract. The strict-gate capture likewise uses 5 pairs. This keeps a full lane at ~2h53m instead of the ~10h+ 20 pairs would take on the shared fleet."
  ],
  "concerns": [
    "Shared-fleet substrate sensitivity is the dominant flake vector: attempt 1 died to a fleet/env outage (.tmp/FUL-PLAT-023/cycle-1/green/vitest-attempt1-env-outage.log is just the RUN header), and attempt 3 failed 4/4 because 13 of 16 CHALLENGE invocations returned provider_error under concurrent load, yielding only 5 refuters against the required 10 (vitest-attempt3-substrate-timeouts.log:16). The lane is honestly green only when the shared inference nodes are healthy, and at ~2h34m-2h53m per attempt the retry cost is high — three attempts spanned roughly ten hours before green.",
    "Default spawn timeout is a latent flake: in attempt 2 the AC-3 holo CLI call was killed at 30016ms (exit 128, vitest-attempt2-oracle-sql-uuid-cast.log:28-40). Fixed by passing { timeoutMs: 14_400_000 } explicitly; any future holo() invocation added without an explicit timeoutMs reintroduces the failure.",
    "The committed smoke log's tail (.tmp/FUL-PLAT-023/smoke-challenge.log:40-41) ends on an Error: REPRO_FAIL: expected insufficient (12<... wait 12>=10 measured?) — this is a retained trace of an earlier INVERTED assertion in the repro script, not a product failure: the JSON printed immediately above shows the correct product output (state=measured, 0/12, rate 0), and the committed smoke-challenge.ts:343-346 now asserts exactly that ('12 rejected refuters over a >=10 floor: measured zero, never insufficient'). A future reader scanning the log tail could misread it; the honest-failure retention is correct but deserves this note.",
    "Two run_flow machine flags remain false for FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR (surface_ok, artifact_fresh) for reasons outside this task's WRITE-ALLOWED files — the flow cannot be machine-certified at the sprint gate until the sprint-wide fixes below land; the reviewer hand-copied playback bytes to the declared artifact path post-run but the recorded flag stays False."
  ],
  "findings": [
    "Sprint-wide machinery gap (a), reviewer-verified: .spec/e2e-policy/fulcrum-surface.json's require_product_target_any predates sprint-04 tokens, so ALL SIX sprint-04 tests fail the identical surface_ok check — confirmed by running e2e_surface_check.py on each. Fix: add tokens like challenge_refuting_gate_pass/insufficient_n, precedent FIX-FUL-INFRA-010-1. Not a product defect.",
    "Sprint-wide machinery gap (b), reviewer-verified: the planner-declared artifact paths .tmp/kb-sprint-tasks-plan/<sprint>/e2e-evidence/*.log are never written by an inline green run_flow play — run_flow writes only its own ev_dir store. Fix driver-side, or redeclare evidence paths under .tmp/<sprint-id>/e2e-evidence/.",
    "Product fact the plan did not know: the binding-capture producer's admission policy is a hardcoded permissive constant (binding-attempts.ts:18, gradeFloor 0) — any planner recipe assuming contract-derived grade floors (tier-0/grade-1 rejection) is unenactable through this producer without touching WRITE-PROHIBITED code; the reachable real rejection mechanism is domain_unclassified via ladder omission, now proven by this lane.",
    "Fleet performance constants, measured and now encoded in the test's budget rationale: 90-550s per real ASSAY/CHALLENGE call depending on concurrent load from other sessions on the same shared inference nodes, and ~5 refuting members per completed CHALLENGE invocation. A 20-pair fixture as originally specified would push one lane past ~10 hours.",
    "The measurement path is genuinely read-only and cheap at realistic scale: the repro measured a 12-attempt capture over five documents totaling ~51KB in 1.4s (smoke-challenge.log:38-39) — no model calls in the measurement path, confirmed by the module importing no db/model client (binding-challenge-metric.ts header) and the loader's read-only transaction (binding-measure.ts:528-604 per the verdict)."
  ],
  "scope_impact": [
    { "target": "FUL-PLAT-024", "found": "This blocked-by task extends the same binding-measure result object, which now carries a challenge: ChallengeMetricResult field alongside assay, and inherits the same strict-fixture constraint (binding-attempts.ts:18 hardcodes gradeFloor:0, making grade_below_floor unreachable).", "change": "Plan its own strict/rejection fixtures around the domain_unclassified ladder-omission mechanism (or schedule a policy-derivation fix in binding-attempts.ts first) and reuse the ChallengeMetricResult shape rather than re-deriving a selector." },
    { "target": "FUL-PLAT-027", "found": "The other blocked-by task consumes the measurement framework this commit extended; the lane also empirically established ~5 refuters per CHALLENGE invocation and 90-550s per fleet call.", "change": "Right-size its invocation budgets from these measured constants instead of the planner's nominal 20, and document the rationale in-line as this test does." },
    { "target": "GATE:FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR", "found": "Flow judged pass by the reviewer (enacts gate step 4, independently reran 4/4 exit 0), but surface_ok=False and artifact_fresh=False for machinery reasons outside this task's WRITE-ALLOWED files.", "change": "Before the sprint gate certifies this flow: add sprint-04 tokens to .spec/e2e-policy/fulcrum-surface.json require_product_target_any, and fix artifact-path emission (driver-side write to the declared path or redeclare under .tmp/<sprint-id>/e2e-evidence/)." },
    { "target": "ROADMAP", "found": "Both machinery gaps are sprint-wide — all six sprint-04 tests fail surface_ok identically, and no inline green play writes the planner-declared evidence path.", "change": "Schedule the two infra fixes as sprint-level blockers preceding sprint-04 gate certification (one surface-policy token addition plus one driver artifact-path fix clears every sprint-04 flow at once)." }
  ],
  "feedback": [
    "The real_metric_sample fixture's '--invocations 20' is far beyond what the 10-refuter floor needs at observed emission rates and would push a single green lane past ~10h on the shared fleet; the recipe should state a floor-oriented budget or explicitly permit empirically justified right-sizing (the implementer had to discover and defend 5-pair sufficiency in-line).",
    "AC-3's GIVEN ('the actual admission gate rejects their grade') presumes grade_below_floor is producible, but the task file never mentions that binding-attempts.ts hardcodes the permissive gradeFloor:0 policy — the prescribed rejection mechanism is unreachable within the task's own WRITE-ALLOWED scope. The task file should have named the reachable rejection mechanism (domain_unclassified ladder omission) or widened scope to the policy constant.",
    "The task file's verify commands are accurate and replayable as written — the reviewer reran the exact vitest command and typecheck/biome gates; no corrections needed there.",
    "Evidence-path expectations are split-brained at plan time: the flow's planner-declared .tmp/kb-sprint-tasks-plan/<sprint>/e2e-evidence/*.log path is never written by an inline green run_flow play, so an implementer following the task file literally will always end with artifact_fresh=False; the planner should either declare the path the driver actually writes or the driver should write the declared path."
  ]
}
```
