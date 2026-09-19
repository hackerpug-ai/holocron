# Task FUL-PLAT-022: Compute ASSAY quote-check measurements with source and attempt floors

> Sprint: [Sprint 04](./SPRINT.md)
> Status: ✅ Completed

Commit: 73387ba890432fa4a51e3fc797063f3c1711fd65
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

## Handoff

```json
{
  "task": "FUL-PLAT-022",
  "commit_sha": "73387ba890432fa4a51e3fc797063f3c1711fd65",
  "done": "This handoff was authored post-land by a fresh mastra-implementer session superseding the dead original implementer chain (quota exhaustion inside a dead crush-driver session); the evidence chain is the two committed reviewer verdicts (.kb-run-sprint/sprint-04-compare-a-local-model-swap-on-identical-evidence/FUL-PLAT-022/cycle-1.verdict.json NEEDS_FIXES at 8cdc361ee, cycle-2.verdict.json APPROVED at 73387ba89) plus the cycle red/green logs committed at the approved sha under .tmp/FUL-PLAT-022/. What landed (merged to main as 68314ccc09, combined diff = 10 files): a pure zero-I/O selector measureAssayQuoteChecks in packages/platform/src/fulcrum/binding-assay-metric.ts (168 lines: denominator = every extracted_claim attempt deduped by attemptId, numerator = recomputed verifyQuote against pinned source bytes with a persisted-vs-recomputed FULCRUM_CAPTURE_INVALID tripwire, floors 20 attempts / 5 distinct sources via ratioFromCounts, never reads `admitted`); a read-only Postgres loader loadAssayQuoteCheckMeasurement in packages/platform/src/fulcrum/binding-measure.ts (SET TRANSACTION READ ONLY first statement, capture-scoped, FULCRUM_CAPTURE_NOT_FOUND/INVALID typed errors); CLI wiring in packages/platform/src/cli/commands/fulcrum-binding-measure.ts extending BindingMeasurementResult with a real `assay` field (23 insertions); and the integration lane tests/sprint-04/fulcrum-assay-floor.test.ts (645 lines, 4 tests = AC-1..AC-4) whose single committed green run (.tmp/FUL-PLAT-022/cycle-5/green/vitest-green.log: 'Tests 4 passed (4)', Duration 10944.62s, start 19:57:11) executed the real holo CLI against isolated PostgreSQL and real fleet captures. Cycle-2 verified the 8cdc361ee..73387ba89 delta was evidence-only (one file, the cycle-5 log) plus a live 6/6 selector probe at HEAD, so the cycle-1 code confirmation carries over.",
  "deviations": [
    "AC-3 strict-gate fixture: the task file (fixtures.real_strict_gate_capture) prescribes source tier 0 + evidence gradeFloor 1 so emitted claims 'must receive actual grade_below_floor decisions'. The landed test instead produces real rejections via domain_unclassified: the strict mission's ladder omits local.repo entirely, so every local.repo-bound claim fails admission for real. Reason (documented in the test header, tests/sprint-04/fulcrum-assay-floor.test.ts:17-32): BINDING_ADMISSION_POLICY at packages/platform/src/fulcrum/binding-attempts.ts:17-18 is a hardcoded permissive {gradeFloor:0}, making grade_below_floor structurally unreachable without editing a file outside this task's WRITE-ALLOWED scope. Reviewer cycle-1 examined and accepted this as 'legitimate and grounded'; the AC's must_observe never names a specific rejection reason.",
    "Metric-sample invocation budget: fixture real_metric_sample prescribes `--invocations 20`; the landed test uses `--invocations 5` (test line 314-315, right-sized in branch commit c22b31034 'cycle-3 — right-size metric sample'). One ASSAY invocation emits multiple extracted-claim members, so 5 invocations reach the >=20-member floor; the floors themselves are untouched and hard-fail at test line 334-336 if unmet. Cycle-1 reviewer judged the budget/floor relationship 'principled, not curve-fitted'.",
    "Spawn-timeout bump: the strict-gate capture run uses timeoutMs 14_400_000 (4h) at test line ~473 — a one-line edit made by the crush-driver during cycle-3/4 (cycle-1 verdict: '30min, since bumped to 4h by the driver's one-line edit'), not by the implementer; it landed in branch commit 8cdc361ee.",
    "Dropped migration rename at merge (confirmed by my reading): the branch tree at 73387ba89 carries 0048_fulcrum_cycle_binding_attribution.sql + 0049_documents_updated_at.sql, while main parent d2b0653d7 carries 0048_documents_updated_at.sql + 0049_fulcrum_cycle_binding_attribution.sql. The branch's 0049_documents_updated_at.sql differs from main's 0048_documents_updated_at.sql by exactly one comment line (the header '-- 0049...' vs '-- 0048...', per git diff of both paths). Merge 68314ccc09 kept main's numbering (0048_documents_updated_at, 0049_fulcrum_cycle_binding_attribution) and dropped the branch rename, as documented in the merge commit message; nothing in this task's code references either ordinal.",
    "Evidence-log labeling: .tmp/FUL-PLAT-022/cycle-1/green/vitest-green.log is a FAILED run (FUL_INFRA_012_MIGRATE_FAILED, 4 skipped, 146.48s) and vitest-green-2.log is an empty RUN header — both committed under 'green/' names before the final code existed. The cycle-1 reviewer's fix instruction ('replacing the mislabeled green logs') was satisfied instead by adding a separate cycle-5/green log; the mislabeled files remain committed at the approved sha.",
    "The committed RED log (.tmp/FUL-PLAT-022/cycle-1/red/vitest-red.log) is an rtk-compacted 2-line summary ('PASS (0) FAIL (0)' plus a pointer to a local rtk tee path that no longer exists on disk), not raw failing output — the actual RED assertion output is unrecoverable from the committed tree."
  ],
  "concerns": [
    "RED-GREEN discipline rests on a weak RED artifact: the committed red log shows zero executed tests and a dead local pointer, so the 'test fails before implementation' claim is attested by the cycle-1 reviewer's live probe and the code history (854c6718d added test+implementation together), not by readable committed RED output.",
    "Only one full-lane green execution exists (cycle-5, 10944.62s / ~3h04m on the real fleet). The lane is slow and substrate-sensitive — cycle-1 recorded eight failed runs on spawn timeouts and one FUL_INFRA_012_MIGRATE_FAILED before any green; future regressions in this lane will be expensive to detect and the fleet must be up (router at 127.0.0.1:4545).",
    "The mislabeled cycle-1 'green' failure logs remain in the committed evidence tree; an future auditor scanning .tmp/FUL-PLAT-022/cycle-1/green/ could misread a failure as claimed-green. Nothing functionally wrong, but it is an evidence-hygiene trap.",
    ".tmp/FUL-PLAT-022/smoke-assay.ts + smoke-assay.log exercise the metric against real Postgres but SEEDED capture rows (log tail: 'against real seeded Postgres capture rows', 13/21 measured, 5/5 insufficient_n). It is honest and labeled as a smoke, but must not be cited as the integration-tier proof — that role belongs solely to the cycle-5 log.",
    "The selector trusts quoteVerified cross-checking as its only integrity tripwire: a capture whose persisted quote_verified values agree with recomputation but whose attempt rows were written incorrectly upstream would measure cleanly. That is by design (the metric is a read-only materialization), but it means capture-producer bugs surface here only as FULCRUM_CAPTURE_INVALID, not as a measured anomaly."
  ],
  "findings": [
    "packages/platform/src/fulcrum/binding-attempts.ts:17-18 hardcodes BINDING_ADMISSION_POLICY {gradeFloor:0} rather than deriving it from the mission contract's per-component gradeFloor — the plan did not know this, and it makes the task file's entire grade_below_floor recipe unproducible through the current producer.",
    "One ASSAY invocation emits multiple extracted-claim members, so the 20-member floor is reachable with 5 invocations; the task file's '--invocations 20' conflated the per-role invocation cap with the member floor.",
    "The metric implementation is exactly the prescribed pattern: pure selector (zero imports of db client / model-client / binding-capture), production verifyQuote recomputation, admission never read (AssayAttemptRecord at binding-assay-metric.ts:38-46 has no `admitted` field — rejection filtering is structurally impossible), denominator-counting rejected and schema-invalid members.",
    "Migration ordinals drifted in BOTH directions between the sprint-04 worktree and main (FUL-PLAT-026's attribution migration is 0048 on the branch, 0049 on main) — any future long-lived fulcrum worktree will hit the same class of collision and should rebase before merge.",
    "rtk log compaction degrades committed TDD evidence: vitest output captured through the harness collapses to 'PASS (n) FAIL (n)' + a machine-local tee path, which is what gutted the red log and half of the cycle-1 green evidence."
  ],
  "scope_impact": [
    {
      "target": "FUL-PLAT-022",
      "found": "Task file Status line still reads 'in_progress' and every REQUIREMENT-CONTRACT requirements[].satisfied/evidence/last_evaluated_* field is null, though the code is approved and merged (73387ba89 -> 68314ccc09).",
      "change": "Complete the completion publication after this handoff: set Status, stamp satisfied=true with evidence = .tmp/FUL-PLAT-022/cycle-5/green/vitest-green.log, last_evaluated_commit=73387ba890432fa4a51e3fc797063f3c1711fd65, last_evaluated_cycle=2."
    },
    {
      "target": "GATE:FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR",
      "found": "Gate is green exactly once: 4/4 tests in 10944.62s (cycle-5 log, corroborated by the cycle-2 live selector probe at HEAD); no flow-level e2e-evidence artifact was written for it, unlike e.g. sprint-03's FLOW logs under e2e-evidence/.",
      "change": "Record the cycle-5 log path as the gate's canonical evidence reference during closeout; optionally mirror a pointer under the sprint's e2e-evidence/ convention for consistency with prior sprints."
    },
    {
      "target": "FUL-PLAT-023",
      "found": "Listed in FUL-PLAT-022's blocks[]; the blocker is landed — binding-measure's result type now carries a real assay field and the pure-metric/loader/CLI seam (ratioFromCounts + typed result extension) is the pattern 023 extends for challenge/laterDisconfirm.",
      "change": "Mark unblocked in sprint planning; 023 should reuse loadAssayQuoteCheckMeasurement's read-only-transaction loader shape rather than inventing a second loader."
    },
    {
      "target": "ROADMAP",
      "found": "BINDING_ADMISSION_POLICY (packages/platform/src/fulcrum/binding-attempts.ts:17-18) ignores the mission contract's gradeFloor, so no fixture can ever produce a real grade_below_floor decision; this task worked around it via domain_unclassified.",
      "change": "Add a small follow-up task to derive the admission policy from the mission contract (or expose an operator override), so future strict-gate fixtures can exercise the grade path for real instead of relying on ladder omission."
    }
  ],
  "feedback": [
    "The real_strict_gate_capture fixture recipe ('setting the local.repo source tier to 0 and the evidence component gradeFloor to 1... must receive actual grade_below_floor decisions') is unimplementable against the current producer — the planner should have verified the admission-policy seam in binding-attempts.ts before writing the recipe. AC text survived only because its must_observe deliberately does not name the rejection reason.",
    "Fixture real_metric_sample's '--invocations 20' conflates the invocation budget with the >=20-member floor; state floors in emitted members and treat invocations as a bounded budget (1..20), which is what the landed test does with 5.",
    "The task should warn implementers that the lane runs multiple hours on the real fleet and that spawnSync default timeouts (30min) will kill capture runs — three cycles died to this before the 4h bump. A suggested timeoutMs belongs in the fixture recipe.",
    "RED_GREEN_REQUIRED should explicitly require raw failing output in the committed red log; an rtk-compacted 'PASS (0) FAIL (0)' summary with a machine-local tee pointer satisfies neither the letter nor the spirit, and this task's red evidence is unrecoverable as a result.",
    "Verify commands as written are correct and runnable (vitest/typecheck/biome scoped paths all match the landed tree); no wrong commands found."
  ]
}
```
