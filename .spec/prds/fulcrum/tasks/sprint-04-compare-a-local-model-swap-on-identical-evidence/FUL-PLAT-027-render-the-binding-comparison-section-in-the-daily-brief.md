# Task FUL-PLAT-027: Render the binding comparison section in the daily brief

> Sprint: [Sprint 04](./SPRINT.md)
> Status: Backlog
> Type: FEATURE
> Priority: P1
> Points: 5
> Assignee: mastra-implementer
> Reviewer: mastra-reviewer
> Proposed By: mastra-planner
> Remediated By: mastra-implementer
> TDD Mode: red_first
> RED_GREEN_REQUIRED: yes

## What this does

Add an actual same-evidence Binding comparison to the existing daily brief and own its post-integration end-to-end journey proof.

## Why

UC-LIS-03 requires both bindings and all three metrics side by side on identical evidence, with honest insufficient_n states and historical attribution.

## How to verify

- `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL` — Four secondary ACs execute real CLI/database/file behavior and direct pure formatter boundaries; 025 remains the primary owner.
- `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-binding-comparison.test.ts -t FLOW-FULCRUM-BINDING-COMPARISON-SIDE-BY-SIDE` — The actual cold-start A/B/later-outcome/brief/restored-A journey passes under the exact governed policies.
- `pnpm typecheck` — Exit 0 for real brief options/CLI/metric composition.

## Scope

- packages/platform/src/fulcrum/brief-renderer.ts
- packages/platform/src/fulcrum/binding-comparison.ts
- packages/platform/src/cli/holo.ts
- tests/sprint-04/fulcrum-measurement-no-model-call.test.ts
- tests/sprint-04/fulcrum-binding-comparison.test.ts

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

## Background

```json
{
  "problem": "The daily brief has no comparison of actual model bindings, so operator model choice lacks a visible deterministic result.",
  "why": "UC-LIS-03 requires both bindings and all three metrics side by side on identical evidence, with honest insufficient_n states and historical attribution.",
  "current": "The real brief renderer publishes documents and dated files with Movers/Seed pool/Discovery wildcard/Nominations/Retired/Loop health; 022/023/024 supply actual read-only metrics.",
  "desired": "The existing brief CLI publishes a nonempty Binding comparison from real capture IDs and one consistent measurement snapshot, preserving its prior sections and publication behavior."
}
```

## Specification

Add an actual same-evidence Binding comparison to the existing daily brief and own its post-integration end-to-end journey proof.

holo fulcrum:brief publishes a real dated file/document containing both concrete bindings, all three count-based scores/floor states and provenance, while retaining every existing brief section.

## Critical constraints

- MUST load both actual capture IDs through the canonical readers and reject unequal pack/source/settings digests, equal bindings or missing actual provider provenance before rendering a comparison.
- MUST render all three real metric numerators/denominators, actual served model names and origin binding IDs; never fabricate a percentage or derive identity from current configuration.
- MUST render the literal insufficient_n and rate unavailable whenever ASSAY attempts<20, distinct sources<5, refuter attempts<10 or distinct queued questions<10.
- MUST choose one asOf timestamp/read snapshot for both bindings and later outcomes, record capture/input/outcome digests and preserve origin attribution as later evidence arrives.
- NEVER call a model in comparison construction/rendering, drop existing brief sections, seed ledger outcomes in tests, or use a journey ID as an AC flow_ref.
- STRICTLY preserve actual publishDocumentForRun/document/file behavior and zero operator-touch mutation; comparison failure cannot leave a misleading partially published report.

## Acceptance criteria

### AC-1: Daily brief publishes actual A/B comparison

GIVEN: The real A/B fixture has two comparable actual captures with all three metric results.

WHEN: The operator invokes the existing brief CLI with explicit capture IDs.

THEN: The real dated file and persisted document contain both actual bindings, all three rates/counts and equal pinned evidence provenance.

TDD_STATE: none

PRIMARY: `false`

FLOW_REF: `FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`

TEST_FILE: `tests/sprint-04/fulcrum-measurement-no-model-call.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-PLAT-027-1",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-1",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem",
  "cases": [
    {
      "start_ref": "real_binding_pair",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Run the actual worktree `holo fulcrum:brief s04-binding-proof --binding-a` A `--binding-b` B `--as-of` the shared timestamp `--json`, with the test-owned output directory.",
          "Read returned briefPath/latestPath from disk and independently read the persisted document by briefId."
        ]
      },
      "end_state": {
        "must_observe": [
          "Both file and document contain a nonempty `Binding comparison` section naming actual A/B served role pairs.",
          "They contain `quote-check pass rate`, `refuting-claim gate-pass rate`, `later admitted-disconfirm rate`, and actual numerator/denominator values equal to the canonical real measurements.",
          "Rendered `packDigest`, A/B inputDigest, outcomeDigest and shared asOf equal the independently loaded snapshot."
        ],
        "must_not_observe": [
          "A JSON-only success without a readable dated file/document, or a static comparison independent of real captures.",
          "An empty `{}` response or unchanged start state with none of the concrete asserted values."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The comparison rendering/publication is omitted or disconnected from actual records.",
      "The required operation is omitted, replaced by a no-op or disconnected dependency, or returns a static constant."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-2: All denominator floors render insufficient_n honestly

GIVEN: Actual metric records and the pure selector boundary cases from 022/023/024 are available.

WHEN: The formatter renders positive and below-floor values, and the real brief reads an actual small sample when one exists.

THEN: Each unmet ASSAY source/attempt, CHALLENGE refuter or later-question floor displays insufficient_n with raw counts and no invented percentage.

TDD_STATE: none

PRIMARY: `false`

FLOW_REF: `FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`

TEST_FILE: `tests/sprint-04/fulcrum-measurement-no-model-call.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-PLAT-027-2",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-2",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem",
  "cases": [
    {
      "start_ref": "real_binding_pair",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Publish/read the real pair brief first.",
          "Call the pure formatter with the already-tested selector outputs for 20/19 ASSAY attempts, five/four sources, 10/9 refuters and 10/9 distinct questions; each value is produced by the actual pure selectors over real captured records, not a fabricated DB/provider response."
        ]
      },
      "end_state": {
        "must_observe": [
          "Positive cases preserve their actual fraction and counts; each below-floor case renders literal `insufficient_n` and no percentage for that metric.",
          "Threshold requirement labels include exact `ASSAY attempts: 20 or more` and `CHALLENGE attempts: 10 or more`, with actual observed counts clearly separate.",
          "The later metric labels `distinct queued questions` and threshold `10` rather than counting refuter/invocation rows."
        ],
        "must_not_observe": [
          "A 100%/0% substituted for missing evidence or requirement text presented as proof that the floor was met.",
          "An empty `{}` response or unchanged start state with none of the concrete asserted values."
        ]
      }
    },
    {
      "start_ref": "real_zero_emission",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Measure the actual zero-emission capture and render its metric view through the actual comparison formatter; retain its real audit provenance without claiming it is a complete comparable A/B capture."
        ]
      },
      "end_state": {
        "must_observe": [
          "All actual zero-denominator metric views contain `insufficient_n`, `0` denominator and no percentage."
        ],
        "must_not_observe": [
          "A successful comparable-pair claim for an incomplete capture.",
          "An empty `{}` response or unchanged start state with none of the concrete asserted values."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The formatter hides insufficient_n, confuses counts with thresholds or always emits a static percentage.",
      "The required operation is omitted, replaced by a no-op or disconnected dependency, or returns a static constant."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-3: Invalid pair cannot publish a misleading comparison

GIVEN: The mission has one real capture A and no second real comparable binding.

WHEN: The operator requests a missing/incomparable explicit pair, then uses the ordinary default brief path.

THEN: The explicit request fails before new publication; the default brief truthfully reports comparison unavailable while retaining real prior sections.

TDD_STATE: none

PRIMARY: `false`

FLOW_REF: `FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`

TEST_FILE: `tests/sprint-04/fulcrum-measurement-no-model-call.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-PLAT-027-3",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-3",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem",
  "cases": [
    {
      "start_ref": "real_missing_pair",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Record current document/file identifiers, then run `holo fulcrum:brief s04-binding-proof --binding-a` A `--binding-b 00000000-0000-0000-0000-000000000000 --json`.",
          "Run ordinary `holo fulcrum:brief s04-binding-proof --json` and read the actual produced file."
        ]
      },
      "end_state": {
        "must_observe": [
          "The explicit invalid pair exits nonzero with `FULCRUM_CAPTURE_NOT_FOUND` or `FULCRUM_BINDING_COMPARISON_UNAVAILABLE` and creates `0` misleading comparison publications.",
          "The default real file contains `Binding comparison` with literal `comparison_unavailable` and a concrete missing-second-binding reason.",
          "The file still contains `Movers`, `Seed pool`, `Discovery wildcard`, `Nominations`, `Retired this cycle` and `Loop health`."
        ],
        "must_not_observe": [
          "An empty successful comparison, duplicate A shown as B, fabricated alternate binding or dropped prior sections.",
          "An empty `{}` response or unchanged start state with none of the concrete asserted values."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "Missing data is replaced by canned comparison success or publication occurs before validation.",
      "The required operation is omitted, replaced by a no-op or disconnected dependency, or returns a static constant."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-4: Published comparison uses one historical read snapshot without inference

GIVEN: Real A/B captures and later outcome events exist at known times.

WHEN: The operator generates the same pair at a fixed asOf and reads file/document provenance under passive process observation.

THEN: Both binding columns use the same asOf, preserve original input/outcome digests, make no model calls and do not acknowledge the brief implicitly.

TDD_STATE: none

PRIMARY: `false`

FLOW_REF: `FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`

TEST_FILE: `tests/sprint-04/fulcrum-measurement-no-model-call.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-PLAT-027-4",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-4",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem",
  "cases": [
    {
      "start_ref": "real_binding_pair",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Read touches count and original A/B cycle snapshots; publish the explicit pair at fixed asOf through the real CLI under passive process-scoped network observation.",
          "Independently recompute each selected outcome set at that same asOf and read the actual file/document snapshot."
        ]
      },
      "end_state": {
        "must_observe": [
          "A/B columns both record the same exact `asOf`; each `inputDigest` and `outcomeDigest` equals its independent historical read.",
          "New inference request count is `0`; touches count and original cycle snapshot bytes are unchanged.",
          "The actual published file/document both contain the same nonempty binding IDs and shared `packDigest`."
        ],
        "must_not_observe": [
          "One column using later current outcomes while the other uses historical data, a hidden model call, or an implicit acknowledgement touch.",
          "An empty `{}` response or unchanged start state with none of the concrete asserted values."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The renderer queries at inconsistent times or uses current config/history rewriting.",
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
| TC-1 | The real dated file and persisted document contain both actual bindings, all three rates/counts and equal pinned evidence provenance. | AC-1 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL` |
| TC-2 | Each unmet ASSAY source/attempt, CHALLENGE refuter or later-question floor displays insufficient_n with raw counts and no invented percentage. | AC-2 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL` |
| TC-3 | The explicit request fails before new publication; the default brief truthfully reports comparison unavailable while retaining real prior sections. | AC-3 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL` |
| TC-4 | Both binding columns use the same asOf, preserve original input/outcome digests, make no model calls and do not acknowledge the brief implicitly. | AC-4 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL` |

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
  },
  "real_binding_pair": {
    "description": "Two actual model-binding captures over the same imported source pack, produced under the earlier shared exclusive router fixture and restored before completion.",
    "seed_method": "cli",
    "records": [
      "Build real_held_out_pack in the test-owned database. Acquire withExclusiveRouterBinding from FUL-INFRA-012; require the current baseline is reconciled and both distinct research models are actually available on the configured mini pool.",
      "Activate baseline A; run the real binding-capture producer with P and a bounded invocation budget sufficient for the observed ASSAY>=20 and CHALLENGE>=10 preconditions (max 20 pairs). Capture all actual IDs/counts/header-backed identities. Use actual queued question cohorts and later real --question follow-ups when an above-floor later signal is required; no invented success outcome.",
      "Activate alternate B through real fleet stop/start --config scratch B.json with only the research role weights exchanged. Capture the same P/settings with a new idempotency key and the same declared invocation budget. Save P/digest, A/B captures, actual model/header identities, original cycle snapshot, command outputs and source/config Git hashes. The bindingId must differ while packDigest/settingsDigest stay equal.",
      "Run all reads/brief publication using the assigned worktree ./bin/holo and the same isolated database. In finally, restore the preserved original config through the managed helper; obtain an actual restored capture/completion and verify the original served pair before releasing ownership. A collision or failed restore is a test failure, never successful cleanup.",
      "This fixture contains actual source documents, runtime commands and outputs; it contains no prewritten claims, provider responses, metric percentages or direct outcome INSERTs."
    ]
  },
  "real_below_floor_pair": {
    "description": "A genuine short bounded capture and a full capture on the same pack/settings; actual observed sample shortfalls determine insufficient_n.",
    "seed_method": "cli",
    "records": [
      "Within the same exclusive fixture and same pack P, capture one real ASSAY/CHALLENGE pair for a short sample and keep its actual emitted/question counts. Do not impose fake claim quotas or edit output rows.",
      "Require at least one actual domain denominator below its floor for the real brief insufficient_n assertion. If the model produces enough members for all floors in that one pair, retain that evidence and use the direct pure formatter boundary case separately; do not label this real capture below floor or skip its assertions. The pure boundary case is value-domain testing, not a claim that those counts came from the provider."
    ]
  },
  "real_missing_pair": {
    "description": "A migrated real test database with an actually captured candidate/source pack but no second binding capture.",
    "seed_method": "cli",
    "records": [
      "Use createFulcrumTestContext and the real import/capture producer to obtain at least one actual candidate and capture A. Do not seed a second model identity or candidate outcome.",
      "Invoke the existing real brief CLI for this mission before any alternate binding capture has occurred, saving the truthful missing-comparison file."
    ]
  }
}
```

## Reading list

- packages/platform/src/fulcrum/brief-renderer.ts:1-100 — Existing sections and publication contract
- packages/platform/src/fulcrum/brief-renderer.ts:267-560 — Actual generator and zero-touch publication
- packages/platform/src/cli/holo.ts:7282-7338 — Existing brief --json arguments/output
- packages/platform/src/fulcrum/cadence.ts:94-126 — Existing brief attribution
- .spec/prds/fulcrum/04-uc-lis.md:50-62 — All three metrics and comparison requirements
- .spec/prds/fulcrum/10-e2e-testing-criteria.md:34-43 — Full comparison and actual attribution tests

## Guardrails

WRITE-ALLOWED:

- packages/platform/src/fulcrum/brief-renderer.ts
- packages/platform/src/fulcrum/binding-comparison.ts
- packages/platform/src/cli/holo.ts
- tests/sprint-04/fulcrum-measurement-no-model-call.test.ts
- tests/sprint-04/fulcrum-binding-comparison.test.ts

WRITE-PROHIBITED:

- packages/platform/src/mission/
- packages/platform/src/fulcrum/rescore.ts
- packages/platform/src/inference/
- packages/platform/src/db/schema/
- tests/harness/
- packages/mobile/
- packages/web/
- tests/sprint-01/
- tests/sprint-02/
- tests/sprint-03/
- /Users/justinrich/models/

Additional operational boundaries:

```json
{
  "operational_write_allowed": [
    "Test-owned PostgreSQL namespace and generated brief directory through actual product CLI/publication.",
    "Private artifacts and the single exclusive router fixture window provided by 012, using its supported managed stop/start/finally-restore contract; no independent lifecycle implementation.",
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
    ".spec/prds/fulcrum/04-uc-lis.md:50-62",
    "packages/platform/src/fulcrum/brief-renderer.ts",
    "FUL-PLAT-022/023/024 typed metric results"
  ],
  "pattern": "Load one consistent read-only A/B measurement snapshot, format it in the existing brief, then use the unchanged real document/file publication seam.",
  "pattern_source": "packages/platform/src/fulcrum/brief-renderer.ts:generateFulcrumBrief; packages/platform/src/mission/document-publish.ts:publishDocumentForRun",
  "anti_pattern": "A canned markdown block, configured aliases instead of served identities, independent query times for later outcomes, changed prior sections or a replacement fake publication path.",
  "implementation_steps": [
    "Implement loadBindingComparison and formatBindingComparison in binding-comparison.ts, consuming canonical 025/022/023/024 APIs with one read-only snapshot/asOf. Validate mission/capture/pack/settings/actual binding identity and return typed comparison-unavailable/incomparable errors.",
    "Extend the real brief generator options and holo.ts CLI argument handling for explicit A/B capture IDs, asOf and a test-owned output directory. Existing --json support is reused. With no explicit pair, deterministically select a valid latest comparable pair; with only one or no pair, render a clear comparison-unavailable section. Explicit invalid/mixed pair fails before publishing a new misleading document/file.",
    "Render both actual served role pairs, raw counts, three rate labels, threshold requirements and literal insufficient_n when needed. Include pack/input/outcome digests and asOf so the document can be independently recomputed. Preserve Movers, Seed pool, Discovery wildcard, Nominations, Retired this cycle, Loop health and optional Reconsider behavior.",
    "Publish through the real existing document/run/file path and latest pointer. Read the actual generated dated markdown file and persisted documents row; assert comparison content/digests agree and touches count is unchanged. Never claim the CLI JSON alone proves file/document publication.",
    "Extend the exact existing new measurement-no-model-call file for four secondary ACs, using the shared 012 real A/B fixture. Add the locked post-integration journey test in its own file, driving cold-start import → real A capture → managed alternate B capture → real later question outcomes → measurement → actual brief publication → restored A. Restore uses the shared fixture, not a dependency on later 013 test code.",
    "Use actual below-floor captures where available, plus direct pure formatter inputs derived from real metric selector boundary cases to prove all four floor branches. Pure formatting cases do not claim those numeric examples came from a provider. The end-to-end journey must separately demonstrate at least one actual insufficient_n case or retain an explicit unmet gate failure."
  ]
}
```

## Agent instructions

For each AC, write the real integration or end-to-end test first. Record its failing output at the product surface. Implement the behavior, rerun the exact verify command, and retain the resulting evidence. Refactor only while that proof stays green. Never substitute mocks, injected product results, runtime skips, or successful no-ops for the required dependency.

## Orchestrator verification protocol

Independently run the task-local verification gates and inspect their captured product results. Run the governed surface and cold-boot checks on the actual tests. Require exact flow ownership and matching human and machine proof fields. After integration, replay the named journey. Planning validation alone does not prove implemented behavior.

## Agent assignment

Implementer: mastra-implementer. Mastra implementer owns the existing PostgreSQL brief publication and deterministic metric reader; reviewer verifies actual generated file/document state and the no-model boundary.

Reviewer: mastra-reviewer.

## Evidence gates

- secondary measurement/brief assertions: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL` — Four secondary ACs execute real CLI/database/file behavior and direct pure formatter boundaries; 025 remains the primary owner.
- post-integration journey: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-binding-comparison.test.ts -t FLOW-FULCRUM-BINDING-COMPARISON-SIDE-BY-SIDE` — The actual cold-start A/B/later-outcome/brief/restored-A journey passes under the exact governed policies.
- typecheck: `pnpm typecheck` — Exit 0 for real brief options/CLI/metric composition.

## Review criteria

- Every AC and TC has real captured proof from its named command.
- The test fails when the product behavior is absent; no fabricated outputs or skipped dependencies.
- Only declared files changed; all applicable hooks pass.

## Coding standards

- /Users/justinrich/Projects/brain/docs/ROOT-CONTEXT.md
- /Users/justinrich/Projects/holocron/AGENTS.md
- /Users/justinrich/models/AGENTS.md

## Dependencies

```json
{
  "depends_on": [
    "FUL-INFRA-012",
    "FUL-PLAT-028",
    "FUL-PLAT-025",
    "FUL-PLAT-026",
    "FUL-PLAT-022",
    "FUL-PLAT-023",
    "FUL-PLAT-024"
  ],
  "blocks": [
    "FUL-INFRA-013"
  ]
}
```

## Capability coverage

```json
{
  "touches_capabilities": [
    "CAP-INFER-01",
    "CAP-EVIDENCE-01",
    "CAP-PUBLISH-01"
  ],
  "provides": [
    "Binding comparison daily brief section",
    "loadBindingComparison",
    "post-integration FLOW-FULCRUM-BINDING-COMPARISON-SIDE-BY-SIDE owner"
  ],
  "consumes": [
    "real A/B BindingMeasurement results",
    "asOf/outcomeDigest later evidence snapshots",
    "existing brief publishDocumentForRun path",
    "012 real A/B fixture"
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
    "024 owns BindingMeasurement.laterDisconfirm and optional binding-measure --as-of ISO_TIMESTAMP. Original captureDigest stays immutable; laterDisconfirm contains asOf and outcomeDigest for the current read snapshot. All three rates remain pure functions of persisted events, not model calls.",
    "024 owns binding-capture run --question QUESTION_ID. The flag starts a new real producer run linked to one stored originating question/candidate; its actual gate outcomes append lineage events. It never accepts a caller-supplied admitted status, quoteVerified flag or fabricated later claim.",
    "Brief/journey/role-swap consumers must measure originating A/B capture IDs, not the later responding capture, so question credit stays with the generating binding. For an A/B comparison, disclose and hold the same later source-pack protocol/asOf window; a different later corpus/settings is incomparable, not silently scored.",
    "FUL-INFRA-012 owns createFulcrumTestContext() -> {worktreeRoot,binHolo,artifactRoot,databaseUrl,runHolo(argv),sql,dispose}. Resolve binHolo to the assigned worktree absolute ./bin/holo. Run it with an argv array, explicit isolated database environment and private output cwd; never execute a globally installed holo or repurpose HOME/CODEX_HOME. Never print credential-bearing environment values.",
    "createFulcrumTestContext creates a uniquely named real PostgreSQL database holocron_fulcrum_s04_<nonce> through the configured real local admin connection, applies the real migration runner from this worktree, verifies tables/grants, and tears down only its exact recorded database after closing its owned CLI processes/connections. Reject production/shared/nonprod names and unknown ownership tokens. No shared-database reset, mock database, synthetic outcome seeding or cache fallback. If database creation/migrations cannot run, report the concrete failure.",
    "FUL-INFRA-012 also owns withExclusiveRouterBinding({artifactRoot}, callback) in tests/harness/fulcrum-fixtures.ts. It exposes {baselineConfigPath,alternateConfigPath,originalRuntimeSnapshot,activateBaseline,activateAlternate,restore,receipts}. This is a real operator-lifecycle fixture; the helper cannot invent capture/model outcomes. All users share this one implementation and serialize the router resource.",
    "Router preflight reads the effective fleet JSON, installed fleet CLI and managed router receipt; matches the live PID start identity, port, executable argv and rendered YAML to the declared router. fleet/launch/state.py:run_directory is HOME/.fleet/.run/<node_id> even for scratch --config, so scratch JSON is not process isolation. If live state cannot be reconciled or another run owns the lease, fail before stopping anything; do not adopt a foreign listener.",
    "Acquire an atomic exclusive lease at the shared absolute user-cache path ~/.cache/holocron-test-locks/fleet-router-<node_id>-<port>.lock, identical across worktrees and artifact roots, with PID/start-time/token and compared receipt/config hashes. Store diagnostic copies in each artifact root, but never put the authoritative lease in a per-test directory. A live owner is FULCRUM_ROUTER_BUSY; ambiguous/stale ownership requires fail-closed reconciliation before any process mutation. Snapshot original JSON and rendered YAML bytes/permissions privately at mode 0600, source/config Git SHA and hash, listener identity and model-info/health responses. Source JSON remains untouched. Prepare A.json and B.json in the private scratch directory; B changes only fleet.roles.divergent.weights and fleet.roles.convergent.weights as needed to exchange the two already served distinct research models, plus the computed fleet_digest. Keep embed, backends, node_set, ports and other roles unchanged.",
    "Validate both scratch JSON documents with the real fleet loader/render path and execute `/Users/justinrich/models/fleet/bin/fleet digest --config` A.json `--record`, then the same for B.json. Do not publish peer digests or edit models repository source/config. Validate each changed weight is hosted by the configured inference nodes and preserve actual ASSAY/CHALLENGE distinctness; no model download/provisioning or backend restart.",
    "For each activation, compare live ownership receipt/PID/start-time/current rendered YAML hash to the latest owned snapshot; call the real `/Users/justinrich/models/fleet/bin/fleet stop --only router --config` the currently active valid scratch config, await owned listener exit, then `fleet start --only router --config` the chosen A/B scratch config. Save the new receipt and actual HTTP readiness. node.py materializes YAML on start and may report already-running if aliases are unchanged, so start alone is not reload proof. Direct editing ~/llm-router/config.yaml and start-omlx-node.sh are not this workflow.",
    "finally restoration is mandatory after success, assertion failure, rejected product input or provider failure: compare current owned receipt/PID/YAML hash, stop only the owned active router, then restart from the preserved original config. Verify exact baseline rendered config bytes/hash and mode, original endpoint/role inventory and a real restored completion through the product capture path when the caller requires model identity. Do not copy an old PID receipt over a new process. If another actor changed the receipt/config, fail with FULCRUM_ROUTER_OWNERSHIP_CHANGED and preserve that foreign state; report restoration incomplete rather than clobbering it or claiming success.",
    "Operational writes are restricted to the private A/B JSON/evidence/lease files and the one matched managed router run directory/receipt/log/YAML via the supported fleet CLI, for the duration of the exclusive lease. Never change Wi-Fi, network interfaces, Tailscale settings, model backend processes, canonical models source, primary Holocron source, or unrelated process trees. The logical fixture cannot be considered complete until the baseline was independently re-observed.",
    "027 extends existing `holo fulcrum:brief M --json` with `--binding-a CAPTURE_ID_A --binding-b CAPTURE_ID_B [--as-of ISO_TIMESTAMP]` and an explicit test-owned output-directory option wired to existing briefsDir. Both binding flags are required together. Existing --json already returns briefPath/latestPath/sectionLineCounts; add comparison provenance without embedding secret configuration. The default no-flags path selects the latest valid complete pair for the mission with equal pinned pack/settings, otherwise emits a truthful comparison-unavailable section.",
    "loadBindingComparison(sql,{missionId,captureA,captureB,asOf}) loads both complete captures, all three metric sets and later outcomes inside one read-only repeatable-read snapshot, reusing canonical pure calculations. Return {asOf,packId,packDigest,settingsDigest,bindings:[{captureId,bindingId,servedRoles,assay,challenge,laterDisconfirm,inputDigest,outcomeDigest}]}. No direct filesystem JSON bundle is an alternative authority.",
    "Render headings/labels: Binding comparison; quote-check pass rate; refuting-claim gate-pass rate; later admitted-disconfirm rate. For each role/binding display actual served model identifiers and counts. Include exact threshold text `ASSAY attempts: 20 or more` and `CHALLENGE attempts: 10 or more`, clearly marked as requirements alongside actual observed counts, not assertions that an unmet threshold passed. A missing floor prints literal insufficient_n and no percentage.",
    "The post-integration journey alone owns the full user path, with owner_task_id FUL-PLAT-027, phase post-integration, test_tier e2e and exact new binding surface/coldboot policy. All four task ACs are secondary to the existing measurement-no-model-call task flow on its exact locked file; 025 remains its unique primary owner."
  ]
}
```

## Notes

```json
[
  "The real A/B prerequisite uses 012 shared fixture code, so this task has no dependency on later 013. The dedicated 013 task separately verifies operator lifecycle failure/rollback properties.",
  "Current source explicitly supports fulcrum:brief <mission> --json. New comparison flags and output-directory wiring are owned here; they are not assumed to already exist."
]
```

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-PLAT-027",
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
      "description": "GIVEN The real A/B fixture has two comparable actual captures with all three metric results. WHEN The operator invokes the existing brief CLI with explicit capture IDs. THEN The real dated file and persisted document contain both actual bindings, all three rates/counts and equal pinned evidence provenance.",
      "maps_to_ac": null,
      "primary": false,
      "flow_ref": "FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
      "test_file": "tests/sprint-04/fulcrum-measurement-no-model-call.test.ts",
      "test_function": "FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
      "test_tier": "integration",
      "verification_service": "real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "scenario": {
        "id": "SC-FUL-PLAT-027-1",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-1",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem",
        "cases": [
          {
            "start_ref": "real_binding_pair",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Run the actual worktree `holo fulcrum:brief s04-binding-proof --binding-a` A `--binding-b` B `--as-of` the shared timestamp `--json`, with the test-owned output directory.",
                "Read returned briefPath/latestPath from disk and independently read the persisted document by briefId."
              ]
            },
            "end_state": {
              "must_observe": [
                "Both file and document contain a nonempty `Binding comparison` section naming actual A/B served role pairs.",
                "They contain `quote-check pass rate`, `refuting-claim gate-pass rate`, `later admitted-disconfirm rate`, and actual numerator/denominator values equal to the canonical real measurements.",
                "Rendered `packDigest`, A/B inputDigest, outcomeDigest and shared asOf equal the independently loaded snapshot."
              ],
              "must_not_observe": [
                "A JSON-only success without a readable dated file/document, or a static comparison independent of real captures.",
                "An empty `{}` response or unchanged start state with none of the concrete asserted values."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The comparison rendering/publication is omitted or disconnected from actual records.",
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
      "id": "AC-2",
      "type": "acceptance_criterion",
      "description": "GIVEN Actual metric records and the pure selector boundary cases from 022/023/024 are available. WHEN The formatter renders positive and below-floor values, and the real brief reads an actual small sample when one exists. THEN Each unmet ASSAY source/attempt, CHALLENGE refuter or later-question floor displays insufficient_n with raw counts and no invented percentage.",
      "maps_to_ac": null,
      "primary": false,
      "flow_ref": "FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
      "test_file": "tests/sprint-04/fulcrum-measurement-no-model-call.test.ts",
      "test_function": "FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
      "test_tier": "integration",
      "verification_service": "real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "scenario": {
        "id": "SC-FUL-PLAT-027-2",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-2",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem",
        "cases": [
          {
            "start_ref": "real_binding_pair",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Publish/read the real pair brief first.",
                "Call the pure formatter with the already-tested selector outputs for 20/19 ASSAY attempts, five/four sources, 10/9 refuters and 10/9 distinct questions; each value is produced by the actual pure selectors over real captured records, not a fabricated DB/provider response."
              ]
            },
            "end_state": {
              "must_observe": [
                "Positive cases preserve their actual fraction and counts; each below-floor case renders literal `insufficient_n` and no percentage for that metric.",
                "Threshold requirement labels include exact `ASSAY attempts: 20 or more` and `CHALLENGE attempts: 10 or more`, with actual observed counts clearly separate.",
                "The later metric labels `distinct queued questions` and threshold `10` rather than counting refuter/invocation rows."
              ],
              "must_not_observe": [
                "A 100%/0% substituted for missing evidence or requirement text presented as proof that the floor was met.",
                "An empty `{}` response or unchanged start state with none of the concrete asserted values."
              ]
            }
          },
          {
            "start_ref": "real_zero_emission",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Measure the actual zero-emission capture and render its metric view through the actual comparison formatter; retain its real audit provenance without claiming it is a complete comparable A/B capture."
              ]
            },
            "end_state": {
              "must_observe": [
                "All actual zero-denominator metric views contain `insufficient_n`, `0` denominator and no percentage."
              ],
              "must_not_observe": [
                "A successful comparable-pair claim for an incomplete capture.",
                "An empty `{}` response or unchanged start state with none of the concrete asserted values."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The formatter hides insufficient_n, confuses counts with thresholds or always emits a static percentage.",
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
      "id": "AC-3",
      "type": "acceptance_criterion",
      "description": "GIVEN The mission has one real capture A and no second real comparable binding. WHEN The operator requests a missing/incomparable explicit pair, then uses the ordinary default brief path. THEN The explicit request fails before new publication; the default brief truthfully reports comparison unavailable while retaining real prior sections.",
      "maps_to_ac": null,
      "primary": false,
      "flow_ref": "FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
      "test_file": "tests/sprint-04/fulcrum-measurement-no-model-call.test.ts",
      "test_function": "FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
      "test_tier": "integration",
      "verification_service": "real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "scenario": {
        "id": "SC-FUL-PLAT-027-3",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-3",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem",
        "cases": [
          {
            "start_ref": "real_missing_pair",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Record current document/file identifiers, then run `holo fulcrum:brief s04-binding-proof --binding-a` A `--binding-b 00000000-0000-0000-0000-000000000000 --json`.",
                "Run ordinary `holo fulcrum:brief s04-binding-proof --json` and read the actual produced file."
              ]
            },
            "end_state": {
              "must_observe": [
                "The explicit invalid pair exits nonzero with `FULCRUM_CAPTURE_NOT_FOUND` or `FULCRUM_BINDING_COMPARISON_UNAVAILABLE` and creates `0` misleading comparison publications.",
                "The default real file contains `Binding comparison` with literal `comparison_unavailable` and a concrete missing-second-binding reason.",
                "The file still contains `Movers`, `Seed pool`, `Discovery wildcard`, `Nominations`, `Retired this cycle` and `Loop health`."
              ],
              "must_not_observe": [
                "An empty successful comparison, duplicate A shown as B, fabricated alternate binding or dropped prior sections.",
                "An empty `{}` response or unchanged start state with none of the concrete asserted values."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "Missing data is replaced by canned comparison success or publication occurs before validation.",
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
      "id": "AC-4",
      "type": "acceptance_criterion",
      "description": "GIVEN Real A/B captures and later outcome events exist at known times. WHEN The operator generates the same pair at a fixed asOf and reads file/document provenance under passive process observation. THEN Both binding columns use the same asOf, preserve original input/outcome digests, make no model calls and do not acknowledge the brief implicitly.",
      "maps_to_ac": null,
      "primary": false,
      "flow_ref": "FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
      "test_file": "tests/sprint-04/fulcrum-measurement-no-model-call.test.ts",
      "test_function": "FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL",
      "test_tier": "integration",
      "verification_service": "real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "scenario": {
        "id": "SC-FUL-PLAT-027-4",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-4",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem",
        "cases": [
          {
            "start_ref": "real_binding_pair",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Read touches count and original A/B cycle snapshots; publish the explicit pair at fixed asOf through the real CLI under passive process-scoped network observation.",
                "Independently recompute each selected outcome set at that same asOf and read the actual file/document snapshot."
              ]
            },
            "end_state": {
              "must_observe": [
                "A/B columns both record the same exact `asOf`; each `inputDigest` and `outcomeDigest` equals its independent historical read.",
                "New inference request count is `0`; touches count and original cycle snapshot bytes are unchanged.",
                "The actual published file/document both contain the same nonempty binding IDs and shared `packDigest`."
              ],
              "must_not_observe": [
                "One column using later current outcomes while the other uses historical data, a hidden model call, or an implicit acknowledgement touch.",
                "An empty `{}` response or unchanged start state with none of the concrete asserted values."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The renderer queries at inconsistent times or uses current config/history rewriting.",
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
      "description": "The real dated file and persisted document contain both actual bindings, all three rates/counts and equal pinned evidence provenance.",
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
      "description": "Each unmet ASSAY source/attempt, CHALLENGE refuter or later-question floor displays insufficient_n with raw counts and no invented percentage.",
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
      "description": "The explicit request fails before new publication; the default brief truthfully reports comparison unavailable while retaining real prior sections.",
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
      "description": "Both binding columns use the same asOf, preserve original input/outcome digests, make no model calls and do not acknowledge the brief implicitly.",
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
    },
    "real_binding_pair": {
      "description": "Two actual model-binding captures over the same imported source pack, produced under the earlier shared exclusive router fixture and restored before completion.",
      "seed_method": "cli",
      "records": [
        "Build real_held_out_pack in the test-owned database. Acquire withExclusiveRouterBinding from FUL-INFRA-012; require the current baseline is reconciled and both distinct research models are actually available on the configured mini pool.",
        "Activate baseline A; run the real binding-capture producer with P and a bounded invocation budget sufficient for the observed ASSAY>=20 and CHALLENGE>=10 preconditions (max 20 pairs). Capture all actual IDs/counts/header-backed identities. Use actual queued question cohorts and later real --question follow-ups when an above-floor later signal is required; no invented success outcome.",
        "Activate alternate B through real fleet stop/start --config scratch B.json with only the research role weights exchanged. Capture the same P/settings with a new idempotency key and the same declared invocation budget. Save P/digest, A/B captures, actual model/header identities, original cycle snapshot, command outputs and source/config Git hashes. The bindingId must differ while packDigest/settingsDigest stay equal.",
        "Run all reads/brief publication using the assigned worktree ./bin/holo and the same isolated database. In finally, restore the preserved original config through the managed helper; obtain an actual restored capture/completion and verify the original served pair before releasing ownership. A collision or failed restore is a test failure, never successful cleanup.",
        "This fixture contains actual source documents, runtime commands and outputs; it contains no prewritten claims, provider responses, metric percentages or direct outcome INSERTs."
      ]
    },
    "real_below_floor_pair": {
      "description": "A genuine short bounded capture and a full capture on the same pack/settings; actual observed sample shortfalls determine insufficient_n.",
      "seed_method": "cli",
      "records": [
        "Within the same exclusive fixture and same pack P, capture one real ASSAY/CHALLENGE pair for a short sample and keep its actual emitted/question counts. Do not impose fake claim quotas or edit output rows.",
        "Require at least one actual domain denominator below its floor for the real brief insufficient_n assertion. If the model produces enough members for all floors in that one pair, retain that evidence and use the direct pure formatter boundary case separately; do not label this real capture below floor or skip its assertions. The pure boundary case is value-domain testing, not a claim that those counts came from the provider."
      ]
    },
    "real_missing_pair": {
      "description": "A migrated real test database with an actually captured candidate/source pack but no second binding capture.",
      "seed_method": "cli",
      "records": [
        "Use createFulcrumTestContext and the real import/capture producer to obtain at least one actual candidate and capture A. Do not seed a second model identity or candidate outcome.",
        "Invoke the existing real brief CLI for this mission before any alternate binding capture has occurred, saving the truthful missing-comparison file."
      ]
    }
  }
}
-->
</details>
