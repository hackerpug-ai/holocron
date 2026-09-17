# Task FUL-PLAT-022: Compute ASSAY quote-check measurements with source and attempt floors

> Sprint: [Sprint 04](./SPRINT.md)
> Status: in_progress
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

Add an explicit ASSAY quote-check metric to the database-only binding measurement API and CLI.

## Why

Twenty real extracted attempts over five distinct source artifacts are required before a quality rate is meaningful; rejected claims still belong in the denominator.

## How to verify

- `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-assay-floor.test.ts -t FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR` — All task-owned cases pass on actual CLI/PostgreSQL/capture evidence; save first red and passing output. No synthetic outcomes, mocks or skipped cases.
- `pnpm typecheck` — Exit 0; shared typed measurement and CLI contracts compile.
- `pnpm biome check --no-errors-on-unmatched packages/platform/src/fulcrum tests/sprint-04` — Exit 0 for the touched metric and sprint test code; normal commit hooks remain enabled.

## Scope

- packages/platform/src/fulcrum/binding-assay-metric.ts
- packages/platform/src/fulcrum/binding-measure.ts
- packages/platform/src/cli/commands/fulcrum-binding-measure.ts
- tests/sprint-04/fulcrum-assay-floor.test.ts

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

## Background

```json
{
  "problem": "Captures persist model attempts but the operator cannot yet see a reliable ASSAY quote-check rate or the minimum sample state.",
  "why": "Twenty real extracted attempts over five distinct source artifacts are required before a quality rate is meaningful; rejected claims still belong in the denominator.",
  "current": "028 supplies actual emitted member records and source snapshots; 025 exposes raw counts and pure ratio arithmetic.",
  "desired": "The read-only measurement CLI exposes a reproducible assay metric computed from all actual emitted ASSAY attempts and the pinned pack, without depending on admission status or new inference."
}
```

## Specification

Add an explicit ASSAY quote-check metric to the database-only binding measurement API and CLI.

For a real capture, assay.numerator/denominator exactly reproduce deterministic quote checks across actual emitted attempts; both sample floors and zero-output state are visible as typed results.

## Critical constraints

- MUST denominator-count every actual emitted extracted-claim member exactly once by attemptId, including schema-invalid and admission-rejected members; invocation audits with zero members contribute zero.
- MUST numerator-count only attempts whose nonempty emitted quote verifies against their exact pinned source bytes; quote verification and admission are separate facts.
- MUST require denominator>=20 and at least five distinct source IDs with distinct pinned source artifact identities; a repeated source is not five sources.
- NEVER predict provider output counts or quality, discard inconvenient rejections, query a model/judge, or mutate capture/claim/measurement rows in the read path.
- STRICTLY preserve origin bindingId, capture/input digest and raw counts alongside measured or insufficient_n; zero denominator is rate:null, not 0%.

## Acceptance criteria

### AC-1: Above-floor ASSAY rate matches raw captured quotes [PRIMARY]

GIVEN: A actual capture has at least twenty emitted ASSAY members and five pinned source artifacts.

WHEN: The operator runs binding-measure and independently recounts emitted members and exact quote matches.

THEN: assay is measured, denominator equals every real ASSAY emitted attempt, and numerator/rate equal independent quote verification against the pinned source bytes.

TDD_STATE: none

PRIMARY: `true`

FLOW_REF: `FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR`

TEST_FILE: `tests/sprint-04/fulcrum-assay-floor.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-assay-floor.test.ts -t FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-PLAT-022-1",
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
          "Run `holo fulcrum:binding-measure` with output-bound A and `--json`.",
          "Independently parse archived ASSAY emitted members and count D; use each real member sourceId and quoteText to compute Q via nonempty exact substring against the original pinned bytes."
        ]
      },
      "end_state": {
        "must_observe": [
          "`assay.state = measured`, `assay.denominator = D`, `D >= 20`, `assay.sourceCount = 5`.",
          "`assay.numerator = Q` and `assay.rate = Q / D`, with returned `bindingId` and `inputDigest` equal to A."
        ],
        "must_not_observe": [
          "A rate calculated from invocation count, admitted-only claims, or expected model quality.",
          "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The metric is disconnected from actual raw emitted attempts.",
      "A constant percentage or model judgment replaces exact quote checks.",
      "The operation is omitted, replaced with a no-op or disconnected store, or returns a static constant for different inputs."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-2: Nineteen attempts or four sources are insufficient

GIVEN: The real capture yields at least twenty actual emitted ASSAY records and five real source snapshots.

WHEN: The pure domain selector measures actual value-input subsets at the exact boundaries while the real CLI measures the full capture.

THEN: Twenty actual attempts and five sources can be measured; nineteen attempts or four distinct sources return insufficient_n with rate:null and unchanged integer counts.

TDD_STATE: none

PRIMARY: `false`

FLOW_REF: `FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR`

TEST_FILE: `tests/sprint-04/fulcrum-assay-floor.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-assay-floor.test.ts -t FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-PLAT-022-2",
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
          "Run the real CLI for A and save its full nonempty measured result.",
          "Call measureAssayQuoteChecks with the first 20 actual attempt records and five actual sources, then the first 19, and then actual attempts from only four actual source identities. Preserve every selected record exactly; do not create synthetic results or write these subsets to PostgreSQL."
        ]
      },
      "end_state": {
        "must_observe": [
          "The 20-attempt/five-source case returns `denominator=20` and `state=measured` with Q recomputed from those real quotes.",
          "The 19-attempt case returns `denominator=19`, literal `insufficient_n` and `rate=null`.",
          "The four-source case returns `sourceCount=4`, literal `insufficient_n` and `rate=null`."
        ],
        "must_not_observe": [
          "`state=measured` below either floor, or a reported 100% for one emitted claim.",
          "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The source floor is ignored or duplicate source joins inflate sourceCount.",
      "A boundary is tested by fabricated capture rows instead of the actual pure selector input domain.",
      "The operation is omitted, replaced with a no-op or disconnected store, or returns a static constant for different inputs."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-3: Admission rejection never removes an extracted attempt

GIVEN: A real strict-tier capture includes emitted extracted claims whose actual admission gate rejects their grade.

WHEN: The operator measures it and independently compares quote verification to admission.

THEN: Every rejected extracted member remains in the denominator, and a verified quote remains in the numerator even when the gate rejects the claim for grade.

TDD_STATE: none

PRIMARY: `false`

FLOW_REF: `FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR`

TEST_FILE: `tests/sprint-04/fulcrum-assay-floor.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-assay-floor.test.ts -t FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-PLAT-022-3",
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
          "Read strict capture S through the product show command; require actual extracted attempts, grade_below_floor rejections and at least one actual quoteVerified=true rejection.",
          "Run `holo fulcrum:binding-measure` S `--json`; independently count all actual members and exact quote matches."
        ]
      },
      "end_state": {
        "must_observe": [
          "`rejectedExtractedCount > 0`, `verifiedButRejectedCount > 0`, and `assay.denominator = allActualExtractedCount`.",
          "`assay.numerator = independentVerifiedQuoteCount`, including verified-but-rejected members; persisted capture and response digests remain unchanged."
        ],
        "must_not_observe": [
          "Rejected attempts dropped from the denominator or admitted-only filtering used for quote-check numerator.",
          "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The implementation mistakes quote verification for overall gate admission.",
      "Rejected emitted members disappear before accounting.",
      "The operation is omitted, replaced with a no-op or disconnected store, or returns a static constant for different inputs."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-4: Zero emissions preserve audit and insufficient state

GIVEN: A real token-limited capture has an actual invocation but no complete emitted members, and the full capture is nonempty.

WHEN: The operator measures both through the same command.

THEN: The zero capture retains its audit and exposes insufficient_n with denominator 0/rate:null, while the positive capture retains its measured result.

TDD_STATE: none

PRIMARY: `false`

FLOW_REF: `FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR`

TEST_FILE: `tests/sprint-04/fulcrum-assay-floor.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-assay-floor.test.ts -t FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-PLAT-022-4",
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
          "Read the real zero-emission capture Z and its actual invocation/response audit, then run `holo fulcrum:binding-measure` Z `--json`."
        ]
      },
      "end_state": {
        "must_observe": [
          "`counts.invocations = 1`, `assay.denominator = 0`, `assay.numerator = 0`, literal `insufficient_n`, and `assay.rate = null`."
        ],
        "must_not_observe": [
          "A fabricated 1/1 measurement, erased invocation audit, or 0% quality reported for no emitted claims.",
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
          "`assay.denominator >= 20` and `assay.state = measured` still reflect A."
        ],
        "must_not_observe": [
          "The same empty result for both actual captures.",
          "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "Zero emissions are counted as one claim or the positive case is replaced by an empty constant.",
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
| TC-1 | assay is measured, denominator equals every real ASSAY emitted attempt, and numerator/rate equal independent quote verification against the pinned source bytes. | AC-1 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-assay-floor.test.ts -t FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR` |
| TC-2 | Twenty actual attempts and five sources can be measured; nineteen attempts or four distinct sources return insufficient_n with rate:null and unchanged integer counts. | AC-2 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-assay-floor.test.ts -t FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR` |
| TC-3 | Every rejected extracted member remains in the denominator, and a verified quote remains in the numerator even when the gate rejects the claim for grade. | AC-3 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-assay-floor.test.ts -t FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR` |
| TC-4 | The zero capture retains its audit and exposes insufficient_n with denominator 0/rate:null, while the positive capture retains its measured result. | AC-4 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-assay-floor.test.ts -t FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR` |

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

- packages/platform/src/fulcrum/gate/verify-quote.ts:1-110 — Deterministic exact quote predicate
- packages/platform/src/fulcrum/admission-writer.ts:44-167 — Admission is separate from quote verification
- packages/platform/src/db/schema/evidence.ts:40-86 — Pinned source bytes and identity
- .spec/prds/fulcrum/04-uc-lis.md:50-62 — ASSAY source and emitted attempt floors

## Guardrails

WRITE-ALLOWED:

- packages/platform/src/fulcrum/binding-assay-metric.ts
- packages/platform/src/fulcrum/binding-measure.ts
- packages/platform/src/cli/commands/fulcrum-binding-measure.ts
- tests/sprint-04/fulcrum-assay-floor.test.ts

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
    ".spec/prds/fulcrum/10-e2e-testing-criteria.md:T-LIS-010",
    "packages/platform/src/fulcrum/gate/verify-quote.ts"
  ],
  "pattern": "Pure domain row selection over an already-validated immutable capture, then shared arithmetic and explicit read-only CLI output.",
  "pattern_source": "packages/platform/src/fulcrum/gate/verify-quote.ts:verifyQuote; FUL-PLAT-025:ratioFromCounts",
  "anti_pattern": "Use admitted claims as the denominator, use overall gate admission as quote pass, or create synthetic capture rows to force a 20/19 boundary.",
  "implementation_steps": [
    "Export measureAssayQuoteChecks(input:{attempts,invocations,sources,bindingId,captureId,inputDigest}) returning {metric:\"assay_quote_check\",bindingId,captureId,inputDigest,state,numerator,denominator,rate,sourceCount,minimumAttempts:20,minimumSources:5}. Validate attempt->invocation->source membership and stable ID uniqueness before computing; do not pool another capture or role.",
    "Select all actual ASSAY extracted_claim members. Recompute quote verification with the production pure quote predicate against immutable source bytes and assert it agrees with the persisted quoteVerified decision; mismatch is FULCRUM_CAPTURE_INVALID. Missing/invalid source or quote stays a denominator member with false quote verification. Count distinct pinned source identities once, regardless of duplicate joins.",
    "Use ratioFromCounts to enforce both floors, then extend binding-measure output with a real assay field. This is a read-only materialization from durable evidence; do not introduce a mutable metric table or silently collect samples. Record the returned numerator/denominator/digest in the test evidence artifact.",
    "Test exact 20/19, five/four source and zero bounds in the pure selector using prefixes of actual emitted attempt records and actual source records; these are direct value inputs to a pure function, never fake DB/provider responses or persisted replacement captures. The same flow must execute the real CLI on a full capture and a real zero-output capture. No arbitrary literal success rates are asserted for the live provider.",
    "Use a real rejecting mission tier fixture to prove quoteVerified can be true while admitted is false. Independently recheck raw quotes with exact substring comparison and stable emitted member IDs rather than calling the metric helper as its own oracle."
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

- tests: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-assay-floor.test.ts -t FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR` — All task-owned cases pass on actual CLI/PostgreSQL/capture evidence; save first red and passing output. No synthetic outcomes, mocks or skipped cases.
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
    "FUL-PLAT-026"
  ],
  "blocks": [
    "FUL-PLAT-023",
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
    "measureAssayQuoteChecks",
    "BindingMeasurement.assay"
  ],
  "consumes": [
    "BindingCaptureV1 actual ASSAY attempt rows",
    "ratioFromCounts",
    "immutable normalized source bytes"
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
  "The source count is the actual distinct held-out source artifact set, not repeated source rows or aliases. No fixed live-model quality score is an expected fixture value.",
  "Exact boundary subsets are pure-function value tests made from actual captured rows; the corresponding integration flow also exercises full CLI/PostgreSQL behavior."
]
```

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-PLAT-022",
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
      "description": "GIVEN A actual capture has at least twenty emitted ASSAY members and five pinned source artifacts. WHEN The operator runs binding-measure and independently recounts emitted members and exact quote matches. THEN assay is measured, denominator equals every real ASSAY emitted attempt, and numerator/rate equal independent quote verification against the pinned source bytes.",
      "maps_to_ac": null,
      "primary": true,
      "flow_ref": "FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR",
      "test_file": "tests/sprint-04/fulcrum-assay-floor.test.ts",
      "test_function": "FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-assay-floor.test.ts -t FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR",
      "test_tier": "integration",
      "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "scenario": {
        "id": "SC-FUL-PLAT-022-1",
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
                "Run `holo fulcrum:binding-measure` with output-bound A and `--json`.",
                "Independently parse archived ASSAY emitted members and count D; use each real member sourceId and quoteText to compute Q via nonempty exact substring against the original pinned bytes."
              ]
            },
            "end_state": {
              "must_observe": [
                "`assay.state = measured`, `assay.denominator = D`, `D >= 20`, `assay.sourceCount = 5`.",
                "`assay.numerator = Q` and `assay.rate = Q / D`, with returned `bindingId` and `inputDigest` equal to A."
              ],
              "must_not_observe": [
                "A rate calculated from invocation count, admitted-only claims, or expected model quality.",
                "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The metric is disconnected from actual raw emitted attempts.",
            "A constant percentage or model judgment replaces exact quote checks.",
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
      "description": "GIVEN The real capture yields at least twenty actual emitted ASSAY records and five real source snapshots. WHEN The pure domain selector measures actual value-input subsets at the exact boundaries while the real CLI measures the full capture. THEN Twenty actual attempts and five sources can be measured; nineteen attempts or four distinct sources return insufficient_n with rate:null and unchanged integer counts.",
      "maps_to_ac": null,
      "primary": false,
      "flow_ref": "FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR",
      "test_file": "tests/sprint-04/fulcrum-assay-floor.test.ts",
      "test_function": "FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-assay-floor.test.ts -t FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR",
      "test_tier": "integration",
      "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "scenario": {
        "id": "SC-FUL-PLAT-022-2",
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
                "Run the real CLI for A and save its full nonempty measured result.",
                "Call measureAssayQuoteChecks with the first 20 actual attempt records and five actual sources, then the first 19, and then actual attempts from only four actual source identities. Preserve every selected record exactly; do not create synthetic results or write these subsets to PostgreSQL."
              ]
            },
            "end_state": {
              "must_observe": [
                "The 20-attempt/five-source case returns `denominator=20` and `state=measured` with Q recomputed from those real quotes.",
                "The 19-attempt case returns `denominator=19`, literal `insufficient_n` and `rate=null`.",
                "The four-source case returns `sourceCount=4`, literal `insufficient_n` and `rate=null`."
              ],
              "must_not_observe": [
                "`state=measured` below either floor, or a reported 100% for one emitted claim.",
                "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The source floor is ignored or duplicate source joins inflate sourceCount.",
            "A boundary is tested by fabricated capture rows instead of the actual pure selector input domain.",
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
      "description": "GIVEN A real strict-tier capture includes emitted extracted claims whose actual admission gate rejects their grade. WHEN The operator measures it and independently compares quote verification to admission. THEN Every rejected extracted member remains in the denominator, and a verified quote remains in the numerator even when the gate rejects the claim for grade.",
      "maps_to_ac": null,
      "primary": false,
      "flow_ref": "FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR",
      "test_file": "tests/sprint-04/fulcrum-assay-floor.test.ts",
      "test_function": "FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-assay-floor.test.ts -t FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR",
      "test_tier": "integration",
      "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "scenario": {
        "id": "SC-FUL-PLAT-022-3",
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
                "Read strict capture S through the product show command; require actual extracted attempts, grade_below_floor rejections and at least one actual quoteVerified=true rejection.",
                "Run `holo fulcrum:binding-measure` S `--json`; independently count all actual members and exact quote matches."
              ]
            },
            "end_state": {
              "must_observe": [
                "`rejectedExtractedCount > 0`, `verifiedButRejectedCount > 0`, and `assay.denominator = allActualExtractedCount`.",
                "`assay.numerator = independentVerifiedQuoteCount`, including verified-but-rejected members; persisted capture and response digests remain unchanged."
              ],
              "must_not_observe": [
                "Rejected attempts dropped from the denominator or admitted-only filtering used for quote-check numerator.",
                "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The implementation mistakes quote verification for overall gate admission.",
            "Rejected emitted members disappear before accounting.",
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
      "description": "GIVEN A real token-limited capture has an actual invocation but no complete emitted members, and the full capture is nonempty. WHEN The operator measures both through the same command. THEN The zero capture retains its audit and exposes insufficient_n with denominator 0/rate:null, while the positive capture retains its measured result.",
      "maps_to_ac": null,
      "primary": false,
      "flow_ref": "FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR",
      "test_file": "tests/sprint-04/fulcrum-assay-floor.test.ts",
      "test_function": "FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-assay-floor.test.ts -t FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR",
      "test_tier": "integration",
      "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "scenario": {
        "id": "SC-FUL-PLAT-022-4",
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
                "Read the real zero-emission capture Z and its actual invocation/response audit, then run `holo fulcrum:binding-measure` Z `--json`."
              ]
            },
            "end_state": {
              "must_observe": [
                "`counts.invocations = 1`, `assay.denominator = 0`, `assay.numerator = 0`, literal `insufficient_n`, and `assay.rate = null`."
              ],
              "must_not_observe": [
                "A fabricated 1/1 measurement, erased invocation audit, or 0% quality reported for no emitted claims.",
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
                "`assay.denominator >= 20` and `assay.state = measured` still reflect A."
              ],
              "must_not_observe": [
                "The same empty result for both actual captures.",
                "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "Zero emissions are counted as one claim or the positive case is replaced by an empty constant.",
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
      "description": "assay is measured, denominator equals every real ASSAY emitted attempt, and numerator/rate equal independent quote verification against the pinned source bytes.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-assay-floor.test.ts -t FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR",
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
      "description": "Twenty actual attempts and five sources can be measured; nineteen attempts or four distinct sources return insufficient_n with rate:null and unchanged integer counts.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-assay-floor.test.ts -t FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR",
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
      "description": "Every rejected extracted member remains in the denominator, and a verified quote remains in the numerator even when the gate rejects the claim for grade.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-assay-floor.test.ts -t FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR",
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
      "description": "The zero capture retains its audit and exposes insufficient_n with denominator 0/rate:null, while the positive capture retains its measured result.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-assay-floor.test.ts -t FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR",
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
