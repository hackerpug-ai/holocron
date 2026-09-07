# Task FUL-PLAT-024: Preserve queued kill-question attribution into the later admitted disconfirm metric

> Sprint: [Sprint 04](./SPRINT.md)
> Status: Backlog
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

Wire real later question-driven retrieval/admission to immutable queue origins and add the later-disconfirm metric to the database-only measurement surface.

## Why

A kill-question is credited to the model binding that queued it only when a later run produces a real gate-admitted refuting claim; retries must not inflate the cohort.

## How to verify

- `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts -t FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM` — All task-owned cases pass on actual CLI/PostgreSQL/capture evidence; save first red and passing output. No synthetic outcomes, mocks or skipped cases.
- `pnpm typecheck` — Exit 0; shared typed measurement and CLI contracts compile.
- `pnpm biome check --no-errors-on-unmatched packages/platform/src/fulcrum tests/sprint-04` — Exit 0 for the touched metric and sprint test code; normal commit hooks remain enabled.

## Scope

- packages/platform/src/fulcrum/binding-later-disconfirm.ts
- packages/platform/src/fulcrum/binding-measure.ts
- packages/platform/src/fulcrum/binding-capture.ts
- packages/platform/src/fulcrum/binding-contract.ts
- packages/platform/src/fulcrum/cadence.ts
- packages/platform/src/fulcrum/admission-writer.ts
- packages/platform/src/cli/commands/fulcrum-binding-capture.ts
- packages/platform/src/cli/commands/fulcrum-binding-measure.ts
- packages/platform/src/cli/holo.ts
- packages/platform/src/db/schema/fulcrum-bindings.ts
- packages/platform/src/db/migrations/0048_fulcrum_kill_question_outcomes.sql
- packages/platform/src/mission/runtime.ts
- packages/platform/src/mission/args.ts
- packages/platform/src/mission/registry.ts
- tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

## Background

```json
{
  "problem": "Current cadence stores question/candidate attribution but lacks capture/binding origin and a distinct-question quality metric linked to actual later producer outcomes.",
  "why": "A kill-question is credited to the model binding that queued it only when a later run produces a real gate-admitted refuting claim; retries must not inflate the cohort.",
  "current": "cadence.ts reads candidate.metadata_json.challenge_questions, writes claim attribution and exposes resolveFulcrumAttributions; 028 now produces immutable queue origins.",
  "desired": "A single canonical queue origin survives real later retrieval/admission, and measurement derives the fraction of distinct origin questions with a qualifying later admitted refute."
}
```

## Specification

Wire real later question-driven retrieval/admission to immutable queue origins and add the later-disconfirm metric to the database-only measurement surface.

A later admitted refute is traceable to its exact origin question/candidate/binding, retries preserve one question numerator/denominator contribution, and the CLI exposes measured or insufficient_n with raw cohort counts.

## Critical constraints

- MUST denominator-count distinct queued questionId values from the originating capture, including unanswered and rejected/no-artifact follow-ups; never count retries or later claims as questions.
- MUST numerator-count a question at most once and only for an actual later emitted claim with admitted gate outcome, refute polarity, same originating candidate/question, and laterRunId != originRunId with admittedAt > queuedAt.
- MUST attribute the numerator to originCaptureId/originBindingId, while retaining the later responding binding separately; a later model must not acquire credit for the original question.
- MUST require at least ten distinct queued questions; below ten or zero reports insufficient_n and rate:null.
- NEVER seed question outcomes/claim status directly, guess a link from text similarity, run models during measurement, mutate original capture snapshots, or count pre-queue/same-run/unrelated supporting evidence.
- STRICTLY reuse the existing cadence/admission attribution seam and 028 producer; the candidate metadata projection is compatibility state, not a second independent question registry.

## Acceptance criteria

### AC-1: A real later admitted refute preserves its origin chain [PRIMARY]

GIVEN: A queued question Q from an actual origin capture has a candidate and a later producer run that admits a real refuting claim.

WHEN: The operator measures the origin capture at an as-of time after the real admission.

THEN: laterDisconfirm includes Q once and the qualifying chain resolves to the original candidate/capture/binding and the actual distinct later run/claim.

TDD_STATE: none

PRIMARY: `true`

FLOW_REF: `FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM`

TEST_FILE: `tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts -t FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-PLAT-024-1",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-1",
  "primary": true,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
  "cases": [
    {
      "start_ref": "real_later_answer",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Run `holo fulcrum:binding-measure` with origin A and `--as-of` the recorded post-admission timestamp `--json`.",
          "Independently read the actual queue row, emitted later attempt, claim gate decision, cycle attribution and appended outcome for Q/CLAIM."
        ]
      },
      "end_state": {
        "must_observe": [
          "`laterDisconfirm.denominator >= 10`, `laterDisconfirm.numerator >= 1`, and `laterDisconfirm.state = measured`.",
          "The qualifyingQuestionIds contain actual `Q` exactly once; candidateId and originBindingId equal the frozen queue origin, while `laterRunId != originRunId` and `admittedAt > queuedAt`.",
          "The linked real claim has `polarity=refute`, captured `status=admitted`, `passesGate=true`, and the actual later response/source digests."
        ],
        "must_not_observe": [
          "A same-run/supporting/rejected claim counted as a qualifying later answer or credit assigned to the later responding binding.",
          "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The later claim is unconnected to actual retrieval/admission or origin IDs are inferred from text.",
      "The operation is omitted, replaced with a no-op or disconnected store, or returns a static constant for different inputs."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-2: Nine distinct questions remain insufficient

GIVEN: The real origin contains at least ten actual queued questions and at least one real later qualifying outcome.

WHEN: The pure cohort selector measures ten then nine actual question IDs with their real linked outcomes, and the CLI reads the full origin.

THEN: Ten questions can be measured; nine return insufficient_n/rate:null without dropping unanswered questions from the denominator.

TDD_STATE: none

PRIMARY: `false`

FLOW_REF: `FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM`

TEST_FILE: `tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts -t FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-PLAT-024-2",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-2",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
  "cases": [
    {
      "start_ref": "real_later_answer",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Measure full A through the real CLI.",
          "Call measureLaterDisconfirm with ten actual question rows including Q and their actual outcomes, then nine unchanged real rows including Q; no persisted fixture state is substituted."
        ]
      },
      "end_state": {
        "must_observe": [
          "The ten-question case returns `denominator=10`, `numerator>=1`, `state=measured` and actual G10/10.",
          "The nine-question case returns `denominator=9`, `numerator>=1`, literal `insufficient_n` and `rate=null`.",
          "Every actual unanswered `questionId` remains in `questionIds`, and `denominator = questionIds.length` includes those unanswered IDs."
        ],
        "must_not_observe": [
          "Denominator counts only answered questions or a measured 100% appears for a one-question cohort.",
          "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The metric applies the floor to follow-up attempts instead of distinct queued questions.",
      "The operation is omitted, replaced with a no-op or disconnected store, or returns a static constant for different inputs."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-3: Retries do not inflate cohort or successful-question count

GIVEN: Q already has one real qualifying later admitted refute and the original queue cohort is frozen.

WHEN: The operator replays the same follow-up idempotency key and measures the origin again at a fixed as-of time.

THEN: The replay preserves run/claim/event IDs, and each question contributes once to both denominator and qualifying numerator.

TDD_STATE: none

PRIMARY: `false`

FLOW_REF: `FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM`

TEST_FILE: `tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts -t FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-PLAT-024-3",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-3",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
  "cases": [
    {
      "start_ref": "real_later_answer",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Replay the exact real `binding-capture run --question` Q command with the same idempotency key s04-followup-Q.",
          "Measure origin A at the same explicit asOf; independently count DISTINCT origin question IDs and DISTINCT qualifying question IDs from the actual event joins."
        ]
      },
      "end_state": {
        "must_observe": [
          "`replay.captureId = L`, replay claim/event IDs equal their original values, and no new invocation is created for that idempotency key.",
          "`after.denominator = before.denominator = DISTINCT questionId count`; `after.numerator = before.numerator = DISTINCT qualifying questionId count` and numerator is at least `1`.",
          "Repeated actual join rows for `Q` preserve `denominator = DISTINCT questionId count` and `numerator = DISTINCT qualifyingQuestionId count`."
        ],
        "must_not_observe": [
          "Repeated attempts, duplicate join rows or multiple qualifying claims for Q counted as additional queued questions.",
          "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The query uses COUNT(*) across a multiplying join or replay creates duplicate successful events.",
      "The operation is omitted, replaced with a no-op or disconnected store, or returns a static constant for different inputs."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-4: Historical measurement distinguishes unanswered from later answered

GIVEN: Q is queued at T0 and its actual later admitted event occurs at T1, with a ten-question origin cohort.

WHEN: The operator measures A just before T1 and just after T1 using the real as-of flag.

THEN: The cohort denominator and origin binding stay fixed; Q is absent before and present after its actual admission, while an empty-question capture is insufficient.

TDD_STATE: none

PRIMARY: `false`

FLOW_REF: `FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM`

TEST_FILE: `tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts -t FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-PLAT-024-4",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-4",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
  "cases": [
    {
      "start_ref": "real_later_answer",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Run `holo fulcrum:binding-measure` A with --as-of set to a timestamp between Q.queuedAt and its actual admittedAt; run again at the recorded post-admission timestamp.",
          "Read the frozen original queue/capture and compare origin binding and selected outcome IDs."
        ]
      },
      "end_state": {
        "must_observe": [
          "`before.denominator = after.denominator >= 10` and `before.bindingId = after.bindingId = Q.originBindingId`.",
          "Q is absent from `before.qualifyingQuestionIds` and appears exactly once in `after.qualifyingQuestionIds`; the later `outcomeDigest` accounts for the actual newly included event."
        ],
        "must_not_observe": [
          "Current outcomes backfilled into an earlier as-of view or original captureDigest/binding rewritten.",
          "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
        ]
      }
    },
    {
      "start_ref": "real_zero_emission",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Run `holo fulcrum:binding-measure` Z `--json` for the actual no-question capture."
        ]
      },
      "end_state": {
        "must_observe": [
          "`laterDisconfirm.denominator=0`, `numerator=0`, `rate=null`, and literal `insufficient_n`."
        ],
        "must_not_observe": [
          "Zero-question sample reported as 0% quality or one fabricated queued question.",
          "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The reader ignores admission time, overwrites original provenance or defaults every cohort to a static result.",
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
| TC-1 | laterDisconfirm includes Q once and the qualifying chain resolves to the original candidate/capture/binding and the actual distinct later run/claim. | AC-1 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts -t FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM` |
| TC-2 | Ten questions can be measured; nine return insufficient_n/rate:null without dropping unanswered questions from the denominator. | AC-2 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts -t FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM` |
| TC-3 | The replay preserves run/claim/event IDs, and each question contributes once to both denominator and qualifying numerator. | AC-3 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts -t FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM` |
| TC-4 | The cohort denominator and origin binding stay fixed; Q is absent before and present after its actual admission, while an empty-question capture is insufficient. | AC-4 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts -t FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM` |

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

- packages/platform/src/fulcrum/cadence.ts:94-126 — Existing brief-side attribution resolver
- packages/platform/src/fulcrum/cadence.ts:166-187 — Current question metadata projection
- packages/platform/src/fulcrum/cadence.ts:225-337 — Later artifact lookup and actual gate admission
- packages/platform/src/fulcrum/admission-writer.ts:84-167 — Real gate outcomes
- .spec/prds/fulcrum/04-uc-lis.md:50-62 — Second CHALLENGE signal and floor

## Guardrails

WRITE-ALLOWED:

- packages/platform/src/fulcrum/binding-later-disconfirm.ts
- packages/platform/src/fulcrum/binding-measure.ts
- packages/platform/src/fulcrum/binding-capture.ts
- packages/platform/src/fulcrum/binding-contract.ts
- packages/platform/src/fulcrum/cadence.ts
- packages/platform/src/fulcrum/admission-writer.ts
- packages/platform/src/cli/commands/fulcrum-binding-capture.ts
- packages/platform/src/cli/commands/fulcrum-binding-measure.ts
- packages/platform/src/cli/holo.ts
- packages/platform/src/db/schema/fulcrum-bindings.ts
- packages/platform/src/db/migrations/0048_fulcrum_kill_question_outcomes.sql
- packages/platform/src/mission/runtime.ts
- packages/platform/src/mission/args.ts
- packages/platform/src/mission/registry.ts
- tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts

WRITE-PROHIBITED:

- packages/platform/src/inference/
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
    ".spec/prds/fulcrum/10-e2e-testing-criteria.md:T-LIS-028",
    "packages/platform/src/fulcrum/cadence.ts:94-337"
  ],
  "pattern": "Freeze the question origin once, append each actual later evaluation event, and compute a DISTINCT question cohort from validated joins.",
  "pattern_source": "packages/platform/src/fulcrum/cadence.ts:resolveFulcrumAttributions and runFulcrumCadenceCycle; packages/platform/src/fulcrum/admission-writer.ts:evaluateAndRecordAdmission",
  "anti_pattern": "Credit the responding model as the question origin, infer lineage by text similarity, deduplicate by claim count, or fabricate an admitted refute fixture.",
  "implementation_steps": [
    "Use fulcrum_kill_questions from 028 as the immutable origin authority. Keep existing candidate.challenge_questions metadata as a derived compatibility projection; new records retain stable questionId, candidateId, originRunId, originInvocationId, originCaptureId, originBindingId and queuedAt. Existing legacy questions lacking real origin binding remain explicitly unattributable, never backfilled from current config and never counted in a measured cohort.",
    "Add migration 0048/table fulcrum_kill_question_outcomes with question_id, origin_capture_id, candidate_id, later_run_id, later_capture_id, later_attempt_id, claim_id, outcome, gate_version, admitted_at and later_binding_id. Enforce foreign keys, unique(question_id,later_attempt_id), append-only protection and indexes for origin-capture/question lookup. Gate events are real production writes, never fixture injection.",
    "Extend binding-capture run with --question QUESTION_ID. Validate the stored question belongs to the requested mission/candidate, runId is new and the actual supplied pack matches the declared evaluation protocol. Pass the real queued question and target candidate into the shared producer's later source retrieval/challenge stages. Keep sourceId/digest/attempt/claim linkage from actual emitted responses; do not manufacture sources with refuting_quote metadata to force cadence success.",
    "Route real resulting claims through evaluateAndRecordAdmission and the existing cadence attribution seam; append the later outcome with frozen gate decision and both bindings in the real transaction. Update candidate answered projection only after qualifying admitted refute. Unsupported, unrelated, rejected, same-run or missing-artifact attempts remain auditable without a successful numerator link. Repeating the idempotency key returns the same run/claim/event identities.",
    "Export loadLaterDisconfirmEvidence(sql,{originCaptureId,asOf}) using a read-only transaction and measureLaterDisconfirm({questions,outcomes,bindingId,captureId,inputDigest,asOf}). Return {metric:\"kill_question_later_admitted_disconfirm\",bindingId,captureId,inputDigest,asOf,state,numerator,denominator,rate,minimumAttempts:10,questionIds,qualifyingQuestionIds}. Distinct immutable origin question IDs form D; qualifying real later admitted-refute IDs form G, bounded 0<=G<=D.",
    "Extend binding-measure with laterDisconfirm and optional --as-of ISO_TIMESTAMP. Default asOf is captured once at command start and printed; explicit asOf gives reproducible historical results without rewriting the original captureDigest. Include a deterministic outcomeDigest for the selected append-only outcome set. Keep origin binding attribution even when responding binding differs.",
    "Drive a genuine later producer run and assert its admitted refute chain. Test exact 10/9 boundaries and duplicate membership using direct pure-function inputs selected from real queue/outcome rows; exercise real CLI before and after the real follow-up. No fabricated performance numerator, no mocked retrieval and no fixed model-answer expectation."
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

- tests: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts -t FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM` — All task-owned cases pass on actual CLI/PostgreSQL/capture evidence; save first red and passing output. No synthetic outcomes, mocks or skipped cases.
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
    "FUL-PLAT-023"
  ],
  "blocks": [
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
    "measureLaterDisconfirm",
    "BindingMeasurement.laterDisconfirm",
    "immutable question-to-later-admitted-refute events",
    "binding-capture --question follow-up entrypoint"
  ],
  "consumes": [
    "actual 028 queuedQuestions with origin IDs",
    "existing cadence attribution/admission service",
    "actual later capture attempt and cycle binding snapshots",
    "ratioFromCounts"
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
    "Brief/journey/role-swap consumers must measure originating A/B capture IDs, not the later responding capture, so question credit stays with the generating binding. For an A/B comparison, disclose and hold the same later source-pack protocol/asOf window; a different later corpus/settings is incomparable, not silently scored."
  ]
}
```

## Notes

```json
[
  "Existing cadence.ts has real gate/attribution code but its metadata-only origin lacks the actual binding. This task extends that production seam and does not count its NULL-role gate replay as a new model-emitted CHALLENGE attempt.",
  "Later qualification preserves the initial cohort and binding. asOf/outcomeDigest provide reproducibility for an inherently later-arriving signal without mutating immutable original capture snapshots."
]
```

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-PLAT-024",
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
      "description": "GIVEN A queued question Q from an actual origin capture has a candidate and a later producer run that admits a real refuting claim. WHEN The operator measures the origin capture at an as-of time after the real admission. THEN laterDisconfirm includes Q once and the qualifying chain resolves to the original candidate/capture/binding and the actual distinct later run/claim.",
      "maps_to_ac": null,
      "primary": true,
      "flow_ref": "FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM",
      "test_file": "tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts",
      "test_function": "FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts -t FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM",
      "test_tier": "integration",
      "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "scenario": {
        "id": "SC-FUL-PLAT-024-1",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-1",
        "primary": true,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
        "cases": [
          {
            "start_ref": "real_later_answer",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Run `holo fulcrum:binding-measure` with origin A and `--as-of` the recorded post-admission timestamp `--json`.",
                "Independently read the actual queue row, emitted later attempt, claim gate decision, cycle attribution and appended outcome for Q/CLAIM."
              ]
            },
            "end_state": {
              "must_observe": [
                "`laterDisconfirm.denominator >= 10`, `laterDisconfirm.numerator >= 1`, and `laterDisconfirm.state = measured`.",
                "The qualifyingQuestionIds contain actual `Q` exactly once; candidateId and originBindingId equal the frozen queue origin, while `laterRunId != originRunId` and `admittedAt > queuedAt`.",
                "The linked real claim has `polarity=refute`, captured `status=admitted`, `passesGate=true`, and the actual later response/source digests."
              ],
              "must_not_observe": [
                "A same-run/supporting/rejected claim counted as a qualifying later answer or credit assigned to the later responding binding.",
                "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The later claim is unconnected to actual retrieval/admission or origin IDs are inferred from text.",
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
      "description": "GIVEN The real origin contains at least ten actual queued questions and at least one real later qualifying outcome. WHEN The pure cohort selector measures ten then nine actual question IDs with their real linked outcomes, and the CLI reads the full origin. THEN Ten questions can be measured; nine return insufficient_n/rate:null without dropping unanswered questions from the denominator.",
      "maps_to_ac": null,
      "primary": false,
      "flow_ref": "FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM",
      "test_file": "tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts",
      "test_function": "FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts -t FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM",
      "test_tier": "integration",
      "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "scenario": {
        "id": "SC-FUL-PLAT-024-2",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-2",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
        "cases": [
          {
            "start_ref": "real_later_answer",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Measure full A through the real CLI.",
                "Call measureLaterDisconfirm with ten actual question rows including Q and their actual outcomes, then nine unchanged real rows including Q; no persisted fixture state is substituted."
              ]
            },
            "end_state": {
              "must_observe": [
                "The ten-question case returns `denominator=10`, `numerator>=1`, `state=measured` and actual G10/10.",
                "The nine-question case returns `denominator=9`, `numerator>=1`, literal `insufficient_n` and `rate=null`.",
                "Every actual unanswered `questionId` remains in `questionIds`, and `denominator = questionIds.length` includes those unanswered IDs."
              ],
              "must_not_observe": [
                "Denominator counts only answered questions or a measured 100% appears for a one-question cohort.",
                "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The metric applies the floor to follow-up attempts instead of distinct queued questions.",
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
      "description": "GIVEN Q already has one real qualifying later admitted refute and the original queue cohort is frozen. WHEN The operator replays the same follow-up idempotency key and measures the origin again at a fixed as-of time. THEN The replay preserves run/claim/event IDs, and each question contributes once to both denominator and qualifying numerator.",
      "maps_to_ac": null,
      "primary": false,
      "flow_ref": "FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM",
      "test_file": "tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts",
      "test_function": "FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts -t FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM",
      "test_tier": "integration",
      "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "scenario": {
        "id": "SC-FUL-PLAT-024-3",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-3",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
        "cases": [
          {
            "start_ref": "real_later_answer",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Replay the exact real `binding-capture run --question` Q command with the same idempotency key s04-followup-Q.",
                "Measure origin A at the same explicit asOf; independently count DISTINCT origin question IDs and DISTINCT qualifying question IDs from the actual event joins."
              ]
            },
            "end_state": {
              "must_observe": [
                "`replay.captureId = L`, replay claim/event IDs equal their original values, and no new invocation is created for that idempotency key.",
                "`after.denominator = before.denominator = DISTINCT questionId count`; `after.numerator = before.numerator = DISTINCT qualifying questionId count` and numerator is at least `1`.",
                "Repeated actual join rows for `Q` preserve `denominator = DISTINCT questionId count` and `numerator = DISTINCT qualifyingQuestionId count`."
              ],
              "must_not_observe": [
                "Repeated attempts, duplicate join rows or multiple qualifying claims for Q counted as additional queued questions.",
                "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The query uses COUNT(*) across a multiplying join or replay creates duplicate successful events.",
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
      "description": "GIVEN Q is queued at T0 and its actual later admitted event occurs at T1, with a ten-question origin cohort. WHEN The operator measures A just before T1 and just after T1 using the real as-of flag. THEN The cohort denominator and origin binding stay fixed; Q is absent before and present after its actual admission, while an empty-question capture is insufficient.",
      "maps_to_ac": null,
      "primary": false,
      "flow_ref": "FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM",
      "test_file": "tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts",
      "test_function": "FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts -t FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM",
      "test_tier": "integration",
      "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "scenario": {
        "id": "SC-FUL-PLAT-024-4",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-4",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real holo CLI and isolated PostgreSQL, consuming actual fleet captures and deterministic admission outcomes",
        "cases": [
          {
            "start_ref": "real_later_answer",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Run `holo fulcrum:binding-measure` A with --as-of set to a timestamp between Q.queuedAt and its actual admittedAt; run again at the recorded post-admission timestamp.",
                "Read the frozen original queue/capture and compare origin binding and selected outcome IDs."
              ]
            },
            "end_state": {
              "must_observe": [
                "`before.denominator = after.denominator >= 10` and `before.bindingId = after.bindingId = Q.originBindingId`.",
                "Q is absent from `before.qualifyingQuestionIds` and appears exactly once in `after.qualifyingQuestionIds`; the later `outcomeDigest` accounts for the actual newly included event."
              ],
              "must_not_observe": [
                "Current outcomes backfilled into an earlier as-of view or original captureDigest/binding rewritten.",
                "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
              ]
            }
          },
          {
            "start_ref": "real_zero_emission",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Run `holo fulcrum:binding-measure` Z `--json` for the actual no-question capture."
              ]
            },
            "end_state": {
              "must_observe": [
                "`laterDisconfirm.denominator=0`, `numerator=0`, `rate=null`, and literal `insufficient_n`."
              ],
              "must_not_observe": [
                "Zero-question sample reported as 0% quality or one fabricated queued question.",
                "An empty `{}` response or unchanged start state with none of the asserted real metric/error values."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The reader ignores admission time, overwrites original provenance or defaults every cohort to a static result.",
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
      "description": "laterDisconfirm includes Q once and the qualifying chain resolves to the original candidate/capture/binding and the actual distinct later run/claim.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts -t FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM",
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
      "description": "Ten questions can be measured; nine return insufficient_n/rate:null without dropping unanswered questions from the denominator.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts -t FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM",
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
      "description": "The replay preserves run/claim/event IDs, and each question contributes once to both denominator and qualifying numerator.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts -t FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM",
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
      "description": "The cohort denominator and origin binding stay fixed; Q is absent before and present after its actual admission, while an empty-question capture is insufficient.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts -t FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM",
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
