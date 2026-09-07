# Task FUL-INFRA-013: Measure the router-config-only role swap on the owned Sprint 04 lane and restore the prior binding

> Sprint: [Sprint 04](./SPRINT.md)
> Status: Backlog
> Type: FEATURE
> Priority: P1
> Points: 5
> Assignee: devops-engineer
> Reviewer: mastra-reviewer
> Proposed By: devops-engineer
> Remediated By: devops-engineer
> TDD Mode: red_first
> RED_GREEN_REQUIRED: yes

## What this does

Implement the real config-only model-swap operator proof on the owned Sprint 04 lane, including same-evidence measurement and verified restoration after success and failure.

## Why

UC-LIS-03 requires actual model A/B measurement on the same evidence with zero Fulcrum code edits/redeploy and a verified return to the original binding.

## How to verify

- `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/role-swap.test.ts -t FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING` — All four operator cases prove actual A/B/A, identical evidence, historical immutability and finally restore after the real product failure.

## Scope

- tests/sprint-04/role-swap.test.ts

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

## Background

```json
{
  "problem": "A router start can report already-running while aliases stay unchanged, and scratch configs still share the node run receipt; the prior draft did not prove a config-only model swap or safe restoration.",
  "why": "UC-LIS-03 requires actual model A/B measurement on the same evidence with zero Fulcrum code edits/redeploy and a verified return to the original binding.",
  "current": "012 owns the correct shared managed lifecycle fixture; 028/025/026 and metrics/027 own the real capture, attribution, rates and brief product surfaces.",
  "desired": "A dedicated operator proof drives real A→B→A with header-backed identities, identical source inputs, historical immutability and finally restoration after a real product-input failure."
}
```

## Specification

Implement the real config-only model-swap operator proof on the owned Sprint 04 lane, including same-evidence measurement and verified restoration after success and failure.

The captured trace proves actual A.bindingId!=B.bindingId, identical pack/settings digests, a truthful brief with all three rates/floor states, original historical snapshots unchanged, and restored actual bindings/config equal baseline A.

## Critical constraints

- MUST use the shared earlier withExclusiveRouterBinding fixture; all managed operations compare PID/start/receipt/config ownership and restore in finally.
- MUST change only scratch fleet role-weight mappings and their recorded digest; no Holocron code edits/redeploy, models source edits, model downloads, backend restarts or network setting changes.
- MUST use real stop then start --only router --config; alias readiness alone and direct runtime YAML edits are not proof that a new served model activated.
- MUST preserve distinct actual served models for divergent and convergent in A, B and restored A; exchange both role mappings if changing one would collide.
- MUST preserve identical pack/source/settings hashes, actual request/invocation/telemetry IDs and historical cycle snapshots throughout the proof.
- NEVER replace failed B requests or restore errors with a green fallback, a dead-port side test, copied metadata, synthetic counts or receipt forgery.

## Acceptance criteria

### AC-1: A/B uses identical evidence and no source redeploy [PRIMARY]

GIVEN: The real binding-pair fixture has a pinned pack and baseline product/source/config hashes.

WHEN: The operator activates alternate role weights and runs the same actual capture/measurement/brief commands.

THEN: A/B have different actual model bindings with identical pack/settings hashes and zero Holocron source changes or redeploys.

TDD_STATE: none

PRIMARY: `true`

FLOW_REF: `FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING`

TEST_FILE: `tests/sprint-04/role-swap.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/role-swap.test.ts -t FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-binding-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-INFRA-013-1",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-1",
  "primary": true,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem",
  "cases": [
    {
      "start_ref": "real_binding_pair",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Run the full real A/B fixture through the owned test and read both product captures and the generated Binding comparison section.",
          "Independently compare source Git status/hash, backend process identity, pack/source/settings digests and actual response-header correlation."
        ]
      },
      "end_state": {
        "must_observe": [
          "`A.bindingId != B.bindingId`, `A.packDigest = B.packDigest`, and `A.settingsDigest = B.settingsDigest`.",
          "Both captures contain nonempty actual `invocationId` and `telemetryId` values; within each capture, `divergent.servedModel != convergent.servedModel`.",
          "The real brief contains `Binding comparison`, both concrete served pairs, all three metric labels and actual observed counts; Holocron source diff and redeploy count are `0`."
        ],
        "must_not_observe": [
          "A displayed model alias change with the same actual served pair, pooled different source inputs or a canned comparison block.",
          "An empty `{}` response or unchanged start state with none of the concrete asserted values."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "A/B uses current config names as identity or silently changes source material.",
      "The required operation is omitted, replaced by a no-op or disconnected dependency, or returns a static constant."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-2: Managed stop/start actually changes the served pair

GIVEN: A successful baseline capture exists and the alternate scratch role map is digest-valid.

WHEN: The shared lifecycle stops the owned router and starts B, then the product makes new real model requests.

THEN: New actual response identities match B and differ from A, while the configured endpoint and source evidence remain the same.

TDD_STATE: none

PRIMARY: `false`

FLOW_REF: `FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING`

TEST_FILE: `tests/sprint-04/role-swap.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/role-swap.test.ts -t FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-binding-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-INFRA-013-2",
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
          "Inspect actual stop/start command receipts, listener start identity and B capture response headers cross-referenced to /model/info.",
          "Compare the served model for each role against baseline actual A identities."
        ]
      },
      "end_state": {
        "must_observe": [
          "The B listener receipt matches the actual live PID/start identity and actual `GET /v1/models` succeeds.",
          "B has nonempty actual `invocationId` and `responseModelId` values from new calls, and its role-to-`servedModel` pair equals the concrete research weights selected in the digest-valid B config.",
          "`A.routerBase = B.routerBase` and `A.packDigest = B.packDigest` while the served role pair differs."
        ],
        "must_not_observe": [
          "An already-running alias check accepted without a real changed completion or an inference backend restart.",
          "An empty `{}` response or unchanged start state with none of the concrete asserted values."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The router start never reloads because requested aliases are unchanged.",
      "The required operation is omitted, replaced by a no-op or disconnected dependency, or returns a static constant."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-3: Successful lifecycle restores original binding and history

GIVEN: B is active and the original A cycle snapshot and rendered runtime config were captured.

WHEN: The helper finally restores baseline and a new real product capture verifies it.

THEN: Restored served models/config equal baseline A, B remains in immutable history, and the old A cycle snapshot is unchanged.

TDD_STATE: none

PRIMARY: `false`

FLOW_REF: `FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING`

TEST_FILE: `tests/sprint-04/role-swap.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/role-swap.test.ts -t FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-binding-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-INFRA-013-3",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-3",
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
          "After finally restoration, independently run the real capture producer for a fresh restored-A invocation and read the original A cycle attribution.",
          "Compare restored actual identity, rendered YAML bytes/mode and prior canonical cycle snapshot."
        ]
      },
      "end_state": {
        "must_observe": [
          "`restored.bindingId = A.bindingId`, actual restored invocation IDs are new and nonempty, and `restored.bindingId != B.bindingId`.",
          "`restored.renderedConfigSha256 = original.renderedConfigSha256`, original mode is preserved and old A cycle snapshot is byte-identical.",
          "Reading actual A and B with the product show command returns their original nonempty `captureId` values and preserves `A.bindingId != B.bindingId`."
        ],
        "must_not_observe": [
          "A copied old receipt masquerading as a restored process or a deleted/rewritten historical B/A capture.",
          "An empty `{}` response or unchanged start state with none of the concrete asserted values."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "Restoration is omitted or old configured metadata is replayed instead of a new completion.",
      "The required operation is omitted, replaced by a no-op or disconnected dependency, or returns a static constant."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-4: A real failure inside B still triggers verified restoration

GIVEN: The exclusive lifecycle has activated B with a valid pack P and a different actual pack/settings digest D2 available.

WHEN: The callback makes a real capture command with --expect-pack-digest D2 for P and lets the typed error unwind.

THEN: The real command fails with digest mismatch, finally restores A, and an independent restored request proves the baseline while retaining the original failure.

TDD_STATE: none

PRIMARY: `false`

FLOW_REF: `FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING`

TEST_FILE: `tests/sprint-04/role-swap.test.ts`

TEST_FUNCTION: `FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING`

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/role-swap.test.ts -t FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING`

TEST_TIER: `integration`

VERIFICATION_SERVICE: `real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem`

SURFACE_POLICY: `.spec/e2e-policy/fulcrum-binding-surface.json`

SCENARIO:

```json
{
  "id": "SC-FUL-INFRA-013-4",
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
          "Within a second exclusive lifecycle activate B, then run the actual worktree `holo fulcrum:binding-capture run` on P with the observed distinct D2 supplied to --expect-pack-digest.",
          "Catch the overall test failure only after the helper finally completes; independently observe the managed listener/config and run a fresh real restored-A capture."
        ]
      },
      "end_state": {
        "must_observe": [
          "The inner command exits nonzero with literal `FULCRUM_PACK_DIGEST_MISMATCH` while B was actually active.",
          "The finally receipt records real stop/start exits and `restored.bindingId = A.bindingId` from a new actual response; rendered config hash equals the baseline.",
          "The original failure remains recorded; rejected request emitted-attempt count equals `0` and no fallback success is substituted."
        ],
        "must_not_observe": [
          "An unrelated dead-port probe counted as proof of restoration or a swallowed original error.",
          "An empty `{}` response or unchanged start state with none of the concrete asserted values."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The callback error bypasses finally, or cleanup claims success without re-observing restored service.",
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
| TC-1 | A/B have different actual model bindings with identical pack/settings hashes and zero Holocron source changes or redeploys. | AC-1 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/role-swap.test.ts -t FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING` |
| TC-2 | New actual response identities match B and differ from A, while the configured endpoint and source evidence remain the same. | AC-2 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/role-swap.test.ts -t FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING` |
| TC-3 | Restored served models/config equal baseline A, B remains in immutable history, and the old A cycle snapshot is unchanged. | AC-3 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/role-swap.test.ts -t FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING` |
| TC-4 | The real command fails with digest mismatch, finally restores A, and an independent restored request proves the baseline while retaining the original failure. | AC-4 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/role-swap.test.ts -t FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING` |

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

- /Users/justinrich/models/fleet/launch/node.py:130-210 — YAML materialization and already-running alias check
- /Users/justinrich/models/fleet/launch/state.py:25-50 — Shared per-node run directory even with scratch --config
- /Users/justinrich/models/fleet/cli.py:59-136 — Supported router-only stop/start --config flags
- /Users/justinrich/models/fleet/render/router_config.py:48-69 — fleet.roles weights mapping
- /Users/justinrich/models/FLEET-SPEC.md:150-194 — Managed router path and backend distinction
- .spec/prds/fulcrum/04-uc-lis.md:50-62 — Config-only comparison and actual attribution

## Guardrails

WRITE-ALLOWED:

- tests/sprint-04/role-swap.test.ts

WRITE-PROHIBITED:

- packages/platform/
- packages/mobile/
- packages/web/
- tests/harness/
- tests/sprint-01/
- tests/sprint-02/
- tests/sprint-03/
- /Users/justinrich/models/

Additional operational boundaries:

```json
{
  "operational_write_allowed": [
    "Private test artifact/lease/A.json/B.json files under the shared 012 fixture ownership receipt.",
    "The single matched managed router process and ~/.fleet/.run/<node_id> generated runtime state via fleet stop/start --only router only, with compare-and-restore semantics.",
    "Test-owned PostgreSQL namespace and generated brief output through real product CLI commands; no fixture outcome inserts.",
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
    "/Users/justinrich/models/fleet/launch/node.py",
    "/Users/justinrich/models/fleet/launch/state.py",
    ".spec/prds/fulcrum/10-e2e-testing-criteria.md:T-LIS-009"
  ],
  "pattern": "Use the shared exclusive real managed-router lifecycle fixture and assert product outcomes before, during and after its lease.",
  "pattern_source": "FUL-INFRA-012:withExclusiveRouterBinding; fleet/launch/node.py:_start_router_component/_stop_node",
  "anti_pattern": "Editing runtime YAML and running start alone, treating scratch config as isolated process state, using manifest-only identities, or testing an unrelated dead endpoint as rollback proof.",
  "implementation_steps": [
    "Implement the single exact locked role-swap test flow using the 012 helper; capture baseline Git/source/config hashes and actual A capture/cycle attribution before activating B.",
    "Activate B by changing only the scratch role weights/digest through supported lifecycle. Capture the same pack/settings and compare actual response-backed role pairs, raw counts and pure metrics. Publish the actual brief and inspect the generated file and persisted document.",
    "Before exiting the successful lease, restore baseline and execute an actual new product capture/completion to prove restored served models equal A; compare old cycle snapshot bytes and original rendered config hash. Assert Holocron product source/redeploy count and canonical models-source diffs are zero.",
    "Run a second owned lifecycle case: activate B, then deliberately submit a real capture request with the wrong expected pack digest. Observe FULCRUM_PACK_DIGEST_MISMATCH from the actual product command; let this error unwind through the helper finally block. After restoration, use an independent real capture and HTTP/config observation to prove A is restored, while the error remains the test outcome. No disconnected fake server or unrelated dead-port probe.",
    "Record a restore receipt with actual command exits, live listener ownership, exact original/restored config digest and actual restored provider identities. If an actor changes ownership, fail with the named collision and retain all evidence without touching foreign state."
  ]
}
```

## Agent instructions

For each AC, write the real integration or end-to-end test first. Record its failing output at the product surface. Implement the behavior, rerun the exact verify command, and retain the resulting evidence. Refactor only while that proof stays green. Never substitute mocks, injected product results, runtime skips, or successful no-ops for the required dependency.

## Orchestrator verification protocol

Independently run the task-local verification gates and inspect their captured product results. Run the governed surface and cold-boot checks on the actual tests. Require exact flow ownership and matching human and machine proof fields. After integration, replay the named journey. Planning validation alone does not prove implemented behavior.

## Agent assignment

Implementer: devops-engineer. Feature proof task. It runs the real role-swap lane against live router/fleet/DB state, proves the binding changes and restores, and keeps production attribution/measurement ownership in the backend planner.

Reviewer: mastra-reviewer.

## Evidence gates

- tests: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/role-swap.test.ts -t FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING` — All four operator cases prove actual A/B/A, identical evidence, historical immutability and finally restore after the real product failure.

## Review criteria

- Every AC and TC has real captured proof from its named command.
- The test fails when the product behavior is absent; no fabricated outputs or skipped dependencies.
- Only declared files changed; all applicable hooks pass.

## Coding standards

- /Users/justinrich/Projects/brain/docs/ROOT-CONTEXT.md
- AGENTS.md
- /Users/justinrich/models/FLEET-SPEC.md

## Dependencies

```json
{
  "depends_on": [
    "FUL-INFRA-012",
    "FUL-PLAT-027"
  ],
  "blocks": []
}
```

## Capability coverage

```json
{
  "touches_capabilities": [
    "CAP-INFER-01"
  ],
  "provides": [
    "config-only actual A/B/A operator evidence",
    "finally restoration after real product failure",
    "historical binding preservation across actual rebind"
  ],
  "consumes": [
    "withExclusiveRouterBinding",
    "real capture/measurement/attribution/brief CLI surfaces"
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
    "Operational writes are restricted to the private A/B JSON/evidence/lease files and the one matched managed router run directory/receipt/log/YAML via the supported fleet CLI, for the duration of the exclusive lease. Never change Wi-Fi, network interfaces, Tailscale settings, model backend processes, canonical models source, primary Holocron source, or unrelated process trees. The logical fixture cannot be considered complete until the baseline was independently re-observed.",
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
  "This task never edits ~/llm-router/config.yaml directly. Actual managed runtime state lives under ~/.fleet/.run/<node_id> and is rendered from the selected valid JSON by fleet start.",
  "A foreign ownership change yields a failed restoration result with preserved evidence; it never authorizes overwriting another actor's router state."
]
```

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-INFRA-013",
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
      "description": "GIVEN The real binding-pair fixture has a pinned pack and baseline product/source/config hashes. WHEN The operator activates alternate role weights and runs the same actual capture/measurement/brief commands. THEN A/B have different actual model bindings with identical pack/settings hashes and zero Holocron source changes or redeploys.",
      "maps_to_ac": null,
      "primary": true,
      "flow_ref": "FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING",
      "test_file": "tests/sprint-04/role-swap.test.ts",
      "test_function": "FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/role-swap.test.ts -t FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING",
      "test_tier": "integration",
      "verification_service": "real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem",
      "surface_policy": ".spec/e2e-policy/fulcrum-binding-surface.json",
      "scenario": {
        "id": "SC-FUL-INFRA-013-1",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-1",
        "primary": true,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem",
        "cases": [
          {
            "start_ref": "real_binding_pair",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Run the full real A/B fixture through the owned test and read both product captures and the generated Binding comparison section.",
                "Independently compare source Git status/hash, backend process identity, pack/source/settings digests and actual response-header correlation."
              ]
            },
            "end_state": {
              "must_observe": [
                "`A.bindingId != B.bindingId`, `A.packDigest = B.packDigest`, and `A.settingsDigest = B.settingsDigest`.",
                "Both captures contain nonempty actual `invocationId` and `telemetryId` values; within each capture, `divergent.servedModel != convergent.servedModel`.",
                "The real brief contains `Binding comparison`, both concrete served pairs, all three metric labels and actual observed counts; Holocron source diff and redeploy count are `0`."
              ],
              "must_not_observe": [
                "A displayed model alias change with the same actual served pair, pooled different source inputs or a canned comparison block.",
                "An empty `{}` response or unchanged start state with none of the concrete asserted values."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "A/B uses current config names as identity or silently changes source material.",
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
      "description": "GIVEN A successful baseline capture exists and the alternate scratch role map is digest-valid. WHEN The shared lifecycle stops the owned router and starts B, then the product makes new real model requests. THEN New actual response identities match B and differ from A, while the configured endpoint and source evidence remain the same.",
      "maps_to_ac": null,
      "primary": false,
      "flow_ref": "FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING",
      "test_file": "tests/sprint-04/role-swap.test.ts",
      "test_function": "FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/role-swap.test.ts -t FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING",
      "test_tier": "integration",
      "verification_service": "real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem",
      "surface_policy": ".spec/e2e-policy/fulcrum-binding-surface.json",
      "scenario": {
        "id": "SC-FUL-INFRA-013-2",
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
                "Inspect actual stop/start command receipts, listener start identity and B capture response headers cross-referenced to /model/info.",
                "Compare the served model for each role against baseline actual A identities."
              ]
            },
            "end_state": {
              "must_observe": [
                "The B listener receipt matches the actual live PID/start identity and actual `GET /v1/models` succeeds.",
                "B has nonempty actual `invocationId` and `responseModelId` values from new calls, and its role-to-`servedModel` pair equals the concrete research weights selected in the digest-valid B config.",
                "`A.routerBase = B.routerBase` and `A.packDigest = B.packDigest` while the served role pair differs."
              ],
              "must_not_observe": [
                "An already-running alias check accepted without a real changed completion or an inference backend restart.",
                "An empty `{}` response or unchanged start state with none of the concrete asserted values."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The router start never reloads because requested aliases are unchanged.",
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
      "description": "GIVEN B is active and the original A cycle snapshot and rendered runtime config were captured. WHEN The helper finally restores baseline and a new real product capture verifies it. THEN Restored served models/config equal baseline A, B remains in immutable history, and the old A cycle snapshot is unchanged.",
      "maps_to_ac": null,
      "primary": false,
      "flow_ref": "FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING",
      "test_file": "tests/sprint-04/role-swap.test.ts",
      "test_function": "FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/role-swap.test.ts -t FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING",
      "test_tier": "integration",
      "verification_service": "real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem",
      "surface_policy": ".spec/e2e-policy/fulcrum-binding-surface.json",
      "scenario": {
        "id": "SC-FUL-INFRA-013-3",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-3",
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
                "After finally restoration, independently run the real capture producer for a fresh restored-A invocation and read the original A cycle attribution.",
                "Compare restored actual identity, rendered YAML bytes/mode and prior canonical cycle snapshot."
              ]
            },
            "end_state": {
              "must_observe": [
                "`restored.bindingId = A.bindingId`, actual restored invocation IDs are new and nonempty, and `restored.bindingId != B.bindingId`.",
                "`restored.renderedConfigSha256 = original.renderedConfigSha256`, original mode is preserved and old A cycle snapshot is byte-identical.",
                "Reading actual A and B with the product show command returns their original nonempty `captureId` values and preserves `A.bindingId != B.bindingId`."
              ],
              "must_not_observe": [
                "A copied old receipt masquerading as a restored process or a deleted/rewritten historical B/A capture.",
                "An empty `{}` response or unchanged start state with none of the concrete asserted values."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "Restoration is omitted or old configured metadata is replayed instead of a new completion.",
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
      "description": "GIVEN The exclusive lifecycle has activated B with a valid pack P and a different actual pack/settings digest D2 available. WHEN The callback makes a real capture command with --expect-pack-digest D2 for P and lets the typed error unwind. THEN The real command fails with digest mismatch, finally restores A, and an independent restored request proves the baseline while retaining the original failure.",
      "maps_to_ac": null,
      "primary": false,
      "flow_ref": "FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING",
      "test_file": "tests/sprint-04/role-swap.test.ts",
      "test_function": "FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/role-swap.test.ts -t FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING",
      "test_tier": "integration",
      "verification_service": "real assigned-worktree holo CLI, PostgreSQL, managed fleet router and filesystem",
      "surface_policy": ".spec/e2e-policy/fulcrum-binding-surface.json",
      "scenario": {
        "id": "SC-FUL-INFRA-013-4",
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
                "Within a second exclusive lifecycle activate B, then run the actual worktree `holo fulcrum:binding-capture run` on P with the observed distinct D2 supplied to --expect-pack-digest.",
                "Catch the overall test failure only after the helper finally completes; independently observe the managed listener/config and run a fresh real restored-A capture."
              ]
            },
            "end_state": {
              "must_observe": [
                "The inner command exits nonzero with literal `FULCRUM_PACK_DIGEST_MISMATCH` while B was actually active.",
                "The finally receipt records real stop/start exits and `restored.bindingId = A.bindingId` from a new actual response; rendered config hash equals the baseline.",
                "The original failure remains recorded; rejected request emitted-attempt count equals `0` and no fallback success is substituted."
              ],
              "must_not_observe": [
                "An unrelated dead-port probe counted as proof of restoration or a swallowed original error.",
                "An empty `{}` response or unchanged start state with none of the concrete asserted values."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The callback error bypasses finally, or cleanup claims success without re-observing restored service.",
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
      "description": "A/B have different actual model bindings with identical pack/settings hashes and zero Holocron source changes or redeploys.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/role-swap.test.ts -t FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING",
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
      "description": "New actual response identities match B and differ from A, while the configured endpoint and source evidence remain the same.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/role-swap.test.ts -t FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING",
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
      "description": "Restored served models/config equal baseline A, B remains in immutable history, and the old A cycle snapshot is unchanged.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/role-swap.test.ts -t FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING",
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
      "description": "The real command fails with digest mismatch, finally restores A, and an independent restored request proves the baseline while retaining the original failure.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/role-swap.test.ts -t FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING",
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
