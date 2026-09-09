# Task FUL-PLAT-028: Capture a version-pinned held-out pack, emitted attempts, and digests

> Sprint: [Sprint 04](./SPRINT.md)
> Status: ✅ Completed
> Commit: 98b5b8fdbfd5c25812e22097eac26df3599b83e1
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

Implement the real pinned-pack capture producer and its CLI, PostgreSQL schema, runtime extraction and provider-provenance seams.

## Why

UC-LIS-03 requires two bindings measured on identical source evidence with honest rejected/empty outcomes and verifiable served identities.

## How to verify

- `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION` — Every task-owned assertion runs against real CLI/PostgreSQL state and its required real fleet evidence; save the first red and passing output. No mocks or skip switches.
- `pnpm typecheck` — Exit 0; the new typed command, persistence and consumer boundaries compile.
- `pnpm biome check --no-errors-on-unmatched packages/platform/src/fulcrum tests/sprint-04` — Exit 0 for touched producer/consumer code and sprint-owned tests; do not bypass commit hooks.

## Scope

- packages/platform/src/fulcrum/binding-contract.ts
- packages/platform/src/fulcrum/binding-capture.ts
- packages/platform/src/fulcrum/binding-attempts.ts
- packages/platform/src/cli/commands/fulcrum-binding-capture.ts
- packages/platform/src/cli/holo.ts
- packages/platform/src/db/schema/fulcrum-bindings.ts
- packages/platform/src/db/schema/index.ts
- packages/platform/src/db/migrations/0046_fulcrum_binding_capture.sql
- packages/platform/src/mission/runtime.ts
- packages/platform/src/mission/cycle.ts
- packages/platform/src/mission/args.ts
- packages/platform/src/mission/registry.ts
- packages/platform/src/inference/telemetry.ts
- tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts
- packages/platform/src/fulcrum/model-client.ts

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

## Background

```json
{
  "problem": "Current ASSAY/CHALLENGE stages return prose while gate evidence remains retrieval-derived, so counting calls or existing claims cannot measure emitted model attempts.",
  "why": "UC-LIS-03 requires two bindings measured on identical source evidence with honest rejected/empty outcomes and verifiable served identities.",
  "current": "runtime.ts preserves retrieval evidence, cycle.ts builds canned evidence, telemetry.ts exposes API-base headers but no complete response model-ID correlation. There is no pinned capture API or capture ledger.",
  "desired": "One real producer supplies immutable source packs, actual emitted claims/refuters, deterministic gate results and header-backed binding provenance to all measurement and cycle consumers."
}
```

## Specification

Implement the real pinned-pack capture producer and its CLI, PostgreSQL schema, runtime extraction and provider-provenance seams.

The product returns a durable captureId whose raw responses account for every emitted attempt, including rejected attempts and zero-output audits, with source digests and actual response-backed role bindings.

## Critical constraints

- MUST collect actual emitted members before schema/admission rejection; do not count calls, retrieval claims or generated fixture text as model attempts.
- MUST use PostgreSQL append-only pack/invocation/attempt/capture records with foreign keys, idempotent identities and transactionally frozen completed snapshots.
- MUST retain zero-emission and failed invocations as auditable incomplete captures; never refuse to preserve them or convert zero to one attempt.
- NEVER accept manifest health, response-body model aliases, random instance IDs or configured revisions as served-model proof.
- STRICTLY keep source hashes/settings pinned, divergent and convergent distinct by actual served model, and all real calls in the existing instrumented fleet client.
- MUST preserve existing non-Fulcrum contracts; replace the Fulcrum path that passes retrieval/canned claims through as though emitted by a model.
- MUST address the canonical live research role names divergent/convergent on real requests; the observed legacy divergent→implementer manifest alias must not bypass the fleet research-role swap.

## Acceptance criteria

### AC-1: Pinned capture reconciles real emitted attempts

GIVEN: A real five-source pack and an empty capture ledger for the unique idempotency key exist.

WHEN: The operator runs the real capture producer and then reads its durable snapshot.

THEN: Capture sourceDigests equal the pinned five source hashes, every emitted response member has one stable attempt row, and real rejections remain in the count.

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
  "id": "SC-FUL-PLAT-028-1",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-1",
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
          "Run `holo fulcrum:binding-capture show` with output-bound A and `--json`; independently read invocation/attempt rows for A.",
          "Parse archived raw response members independently and compare their invocation/ordinal IDs with the returned attempts; repeat the original run idempotency key."
        ]
      },
      "end_state": {
        "must_observe": [
          "`sourceDigests.length = 5` and every SHA-256 equals the corresponding original pinned source bytes.",
          "`attempts.length > 0` and the set of (invocationId, ordinal, payloadDigest) equals all emitted members, including rejected members.",
          "`replay.captureId = original.captureId`, replay runIds equal original runIds, and the invocation row count does not increase.",
          "At least one valid actual extracted finding creates or references a real `candidateId` scoped to the capture mission, and its linked claims/questions preserve that ID; the cold-start candidate count becomes greater than `0` through the product producer."
        ],
        "must_not_observe": [
          "`captureId` absent or a new capture/run created by the idempotent replay.",
          "Any emitted rejected member absent from `attempts`, or one fabricated attempt per invocation.",
          "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The capture writer is a no-op or disconnected from PostgreSQL.",
      "The producer counts calls or retrieval fixture claims instead of actual emitted members.",
      "The real operation is omitted, replaced by a no-op, or returns the same static result for different inputs."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-2: Zero emission retains a durable invocation audit

GIVEN: A real one-token capture request and a separate real nonempty capture are available.

WHEN: The operator reads both captures after their actual provider calls finish.

THEN: The short response has one real invocation audit and zero emitted attempts with the actual error/status; the nonempty control still contains real attempts.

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
  "id": "SC-FUL-PLAT-028-2",
  "use_case_ref": "UC-LIS-03",
  "ac_ref": "AC-2",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses",
  "cases": [
    {
      "start_ref": "real_zero_emission",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Read the output-bound short-response captureId using `holo fulcrum:binding-capture show` with `--json`.",
          "Read the associated actual telemetry row and raw response; independently confirm there are zero complete emitted members."
        ]
      },
      "end_state": {
        "must_observe": [
          "`invocations.length = 1`, a nonempty telemetryId and responseDigest, and `attempts.length = 0`.",
          "`status = incomplete` when the actual raw output is empty or unparseable; its actual `empty` or `parse_error` reason is retained."
        ],
        "must_not_observe": [
          "`attempts.length = 1` fabricated for the one call.",
          "A missing capture/audit or a claimed measured rate for zero emissions.",
          "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
        ]
      }
    },
    {
      "start_ref": "real_completed_capture",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Read the real nonempty A capture through `holo fulcrum:binding-capture show` with `--json`."
        ]
      },
      "end_state": {
        "must_observe": [
          "`attempts.length > 0` equals actual emitted members from the archived responses."
        ],
        "must_not_observe": [
          "Every capture reduced to the same constant empty audit.",
          "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "Empty output discards the invocation or becomes one successful attempt.",
      "The product always returns a canned empty audit irrespective of actual output.",
      "The real operation is omitted, replaced by a no-op, or returns the same static result for different inputs."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-3: Digest mismatch fails before another inference call

GIVEN: P is a verified source pack and D2 is the actual distinct digest returned by the one-token settings pack.

WHEN: The operator requests capture of P while supplying D2 as the expected digest.

THEN: The command returns FULCRUM_PACK_DIGEST_MISMATCH, preserves P, and creates no new invocation for the rejected request.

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
  "id": "SC-FUL-PLAT-028-3",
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
          "Create the real one-token settings pack and bind D2 to its returned digest; require `D2 != D`.",
          "Run `holo fulcrum:binding-capture run --mission s04-binding-proof --pack` with P, `--invocations 1 --idempotency-key s04-digest-reject --expect-pack-digest` with D2 and `--json`.",
          "Read the original P/A through the show commands and query the rejected idempotency key."
        ]
      },
      "end_state": {
        "must_observe": [
          "Nonzero exit and literal `FULCRUM_PACK_DIGEST_MISMATCH`.",
          "`original.packDigest = D` and `original.attempts.length > 0`; rejected-key invocation count equals `0`."
        ],
        "must_not_observe": [
          "A completed capture for `s04-digest-reject` or silent replacement of P by the different settings pack.",
          "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "Capture bypasses source/settings digest validation or mutates the pinned pack.",
      "Digest rejection occurs only after a model call.",
      "The real operation is omitted, replaced by a no-op, or returns the same static result for different inputs."
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  }
}
```

### AC-4: Provider headers establish the actual binding

GIVEN: Real ASSAY and CHALLENGE response records and configured manifest diagnostics are available.

WHEN: The capture producer correlates the actual headers to the actual /model/info response.

THEN: Each successful invocation stores exactly one matching concrete served model and telemetry ID; configured aliases never substitute for missing provenance.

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
  "id": "SC-FUL-PLAT-028-4",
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
          "Read the actual response headers and captured /model/info entry for each invocation in A.",
          "Independently match `x-litellm-model-id` to model_info.id and normalized `x-litellm-model-api-base` to litellm_params.api_base, then compare the command snapshot."
        ]
      },
      "end_state": {
        "must_observe": [
          "`binding.responseModelId` equals the actual response model-ID header and `binding.apiBase` equals the actual API-base header.",
          "`binding.servedModel` equals the matched concrete model entry; `binding.telemetryId` names the real call row.",
          "The actual `divergent.servedModel != convergent.servedModel` for every completed pair, with nonempty invocation IDs.",
          "Actual request model groups are `divergent` for ASSAY and `convergent` for CHALLENGE, even when configured diagnostic aliases are `implementer` or `reviewer`."
        ],
        "must_not_observe": [
          "Requested aliases `implementer`, `reviewer`, `divergent` or `convergent` accepted as the concrete identity without the matching provider entry.",
          "Random instance suffixes used to make equal actual models appear distinct.",
          "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
        ]
      }
    }
  ],
  "negative_control": {
    "would_fail_if": [
      "The capture copies configured modelRevision or the rewritten response model alias.",
      "Two equal served models pass because their request aliases or random IDs differ.",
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
| TC-1 | Capture sourceDigests equal the pinned five source hashes, every emitted response member has one stable attempt row, and real rejections remain in the count. | AC-1 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION` |
| TC-2 | The short response has one real invocation audit and zero emitted attempts with the actual error/status; the nonempty control still contains real attempts. | AC-2 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION` |
| TC-3 | The command returns FULCRUM_PACK_DIGEST_MISMATCH, preserves P, and creates no new invocation for the rejected request. | AC-3 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION` |
| TC-4 | Each successful invocation stores exactly one matching concrete served model and telemetry ID; configured aliases never substitute for missing provenance. | AC-4 | `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION` |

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

- packages/platform/src/mission/runtime.ts:966-1158 — Existing prose-only stages and retrieval evidence handoff to replace on Fulcrum path
- packages/platform/src/mission/cycle.ts:100-195 — Canned cycle evidence must not reach the Fulcrum capture producer
- packages/platform/src/inference/telemetry.ts:889-1110 — Instrumented fleet request, actual response headers and raw content
- packages/platform/src/fulcrum/admission-writer.ts:44-167 — Real deterministic admission and persisted decision semantics
- packages/platform/src/db/schema/evidence.ts:40-86 — Canonical immutable normalized source bytes and SHA-256 binding
- packages/platform/src/db/migrations/0042_fulcrum_evidence_immutability.sql:1-180 — Append-only trigger and role-grant pattern
- .spec/prds/fulcrum/09-technical-requirements/00-architecture-decisions.md:136-172 — ADR-008 actual roles and deterministic measurement
- packages/platform/src/inference/resolve-model.ts:338-416 — Current resolver returns entry.litellmModelId; the Fulcrum per-call adapter must address canonical live research roles.

## Guardrails

WRITE-ALLOWED:

- packages/platform/src/fulcrum/binding-contract.ts
- packages/platform/src/fulcrum/binding-capture.ts
- packages/platform/src/fulcrum/binding-attempts.ts
- packages/platform/src/cli/commands/fulcrum-binding-capture.ts
- packages/platform/src/cli/holo.ts
- packages/platform/src/db/schema/fulcrum-bindings.ts
- packages/platform/src/db/schema/index.ts
- packages/platform/src/db/migrations/0046_fulcrum_binding_capture.sql
- packages/platform/src/mission/runtime.ts
- packages/platform/src/mission/cycle.ts
- packages/platform/src/mission/args.ts
- packages/platform/src/mission/registry.ts
- packages/platform/src/inference/telemetry.ts
- tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts
- packages/platform/src/fulcrum/model-client.ts

WRITE-PROHIBITED:

- packages/mobile/
- packages/web/
- packages/platform/src/fulcrum/brief-renderer.ts
- packages/platform/src/fulcrum/rescore.ts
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
    ".spec/prds/fulcrum/04-uc-lis.md:50-62",
    "packages/platform/src/mission/runtime.ts:966-1158"
  ],
  "pattern": "Share one typed real extraction/admission producer between initial and continued Fulcrum cycles, persist append-only events, and build immutable comparable captures from those events.",
  "pattern_source": "packages/platform/src/fulcrum/admission-writer.ts:evaluateAndRecordAdmission; packages/platform/src/mission/runtime.ts:runMissionTemplate",
  "anti_pattern": "A test-only output bundle, a call-count denominator, a model-graded score, a schema-accepted placeholder, or retrieval evidence relabeled as model extraction.",
  "implementation_steps": [
    "Add the strict shared schemas and migration 0046 for fulcrum_binding_packs, fulcrum_binding_invocations, fulcrum_binding_attempts, fulcrum_binding_captures and fulcrum_kill_questions. Use UUID primary IDs, mission/run/pack foreign keys, unique capture/idempotency and invocation+ordinal keys, indexes for capture/stage/source/origin lookups, CHECKs for count/status validity, append-only UPDATE/DELETE/TRUNCATE protection and the existing application-role grant discipline. Existing migration runner discovers SQL files; verify next ordinal before landing without editing another actor's migration.",
    "Pin source bytes and active mission/gate/settings versions through binding-pack pin. Rehash full normalizedText and compare contentHash on pin and pre-run verify. Same mission+label+version with different bytes/settings is a typed conflict. Never silently repin a capture. New source versions create a new pack identity.",
    "028 additionally owns `holo fulcrum:binding-pack import --mission M --manifest FILE --label L --max-output-tokens N --json`: strict source-artifact manifest schemaVersion=1, artifacts[{path,title,sourceUrl,sourceDomain,retrievedAt,sha256}]. Read actual UTF-8 file bytes, verify declared hashes, normalize only documented line endings, record honest source provenance and normalized hash, and insert/reuse canonical sources through binding-capture.ts before atomically pinning their IDs. Imported local artifacts use source_kind=self_sourced and self_sourced=true; never label them as fetched third-party material. Conflicting/missing files fail before a pack is committed. The manifest cannot contain claims, attempts, passesGate, quoteVerified, scores or provider outcomes. Import requires no inference/embedding or existing corpus. Existing document ingest does not currently populate normalized_text and is not assumed to satisfy this source-artifact contract.",
    "028 owns packages/platform/src/fulcrum/model-client.ts: runFulcrumModelCall accepts only role divergent or convergent, loads the current endpoint/capacity configuration, and uses the existing runFleetModelCall resolveOptions.manifest parameter with a validated per-call manifest copy whose selected litellmModelId is the canonical role name itself. Do not mutate the cached/global manifest or preserve coder aliases as request model names. The adapter preserves the configured loopback endpoint and limits, forces allowEscape=false, verifies the actual /model/info group exists, and keeps configured modelRevision diagnostic-only. Both initial/continued Fulcrum producers call this instrumented adapter. This deterministic vocabulary adapter makes fleet.roles.divergent/convergent.weights swaps affect real requests despite the currently observed legacy divergent→implementer manifest map; it introduces no host/model setting or fallback role in Fulcrum.",
    "Extend runMissionTemplate args and registered stage outputs for a typed optional Fulcrum binding evaluation descriptor: missionId, packId, captureId and evaluation settings. Run the existing evidence-research template with instantiation fulcrum; retrieve exactly pinned source bytes when this descriptor is present. Ordinary Fulcrum cycles use the same producer and pin their actual retrieved sources before invocation.",
    "Send full pinned source text and source IDs to divergent for a JSON array of extracted claims, then actual extracted claims and source bytes to convergent for refuters and kill questions. Parse actual raw content deterministically; retain raw content separately from reasoning fallback, stable emitted member ordinal, payload digest and per-member errors. Invalid emitted members remain rejected attempts; malformed whole JSON is a parse-error audit with zero parsed members. Do not repair missing claims with generated prose or copy retrieval claims into output.",
    "The real producer must also resolve/create the candidate needed by emitted findings and queued questions: reuse the explicitly targeted existing mission candidate when present; otherwise persist a raw candidate from the actual extracted finding through binding-attempts.ts with a stable capture/idempotency identity, real missionId and actual finding title. Attach valid emitted claims and all queued questions to that actual candidate. IDs and admission fields are assigned/validated by deterministic production code, never supplied as successful fixture outcomes. This is necessary for the cold-boot capture to feed the real selector/brief, whose current generator rejects a mission with no candidates. Retries reuse candidate IDs; malformed emitted members remain audited without inventing a candidate or claim.",
    "Route parsed valid source-linked claims through the real quote-check and admission code using source bytes read from PostgreSQL. Persist actual claims, quoteVerified, admitted and rejection reasons through production writers. Include emitted refuters and durable candidate-linked kill-question origins; later admitted-answer linkage belongs to 024. The model supplies claim/quote/question text only, never passesGate, grade, score or quoteVerified.",
    "Extend the existing telemetry client to preserve both actual LiteLLM identity headers and the concrete matching /model/info entry on chat responses. Fail closed if the response cannot be attributed or two roles resolve to the same served model. Store the raw response digest, telemetry correlation and header-backed identity with each invocation; preserve a failed invocation audit before surfacing errors.",
    "Register all binding-pack and binding-capture CLI modes/flags in holo.ts and the command module. Enforce bounded invocations/output tokens and reuse the real mission idempotency/run lifecycle. Finalize complete captures transactionally only after integrity validation; incomplete captures are still visible with real error/status and zero-emission audits. Repeat the same idempotency key returns the same capture/run IDs and never makes another call.",
    "Extend only the new cycle-attribution test file with secondary producer assertions. Direct SQL is read-only except an explicit rolled-back immutability rejection probe. Save real raw capture evidence; never seed ledger outcome rows or substitute a provider."
  ]
}
```

## Agent instructions

For each AC, write the real integration or end-to-end test first. Record its failing output at the product surface. Implement the behavior, rerun the exact verify command, and retain the resulting evidence. Refactor only while that proof stays green. Never substitute mocks, injected product results, runtime skips, or successful no-ops for the required dependency.

## Orchestrator verification protocol

Independently run the task-local verification gates and inspect their captured product results. Run the governed surface and cold-boot checks on the actual tests. Require exact flow ownership and matching human and machine proof fields. After integration, replay the named journey. Planning validation alone does not prove implemented behavior.

## Agent assignment

Implementer: mastra-implementer. Mastra implementer owns the mission runtime, instrumented fleet client, strict schema registration and Postgres transaction seams; reviewer checks the causal extraction-to-ledger path.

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
    "FUL-INFRA-012"
  ],
  "blocks": [
    "FUL-PLAT-025",
    "FUL-PLAT-026",
    "FUL-PLAT-022",
    "FUL-PLAT-023",
    "FUL-PLAT-024"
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
    "BindingCaptureV1 PostgreSQL producer",
    "actual emitted attempts and rejection outcomes",
    "pinned pack CLI",
    "response-backed ResolvedBindingV1",
    "durable kill-question origin IDs"
  ],
  "consumes": [
    "existing sources fetch artifacts",
    "runMissionTemplate evidence-research runtime",
    "runFleetModelCall telemetry",
    "Fulcrum deterministic quote/admission gates"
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
  "Source finding: runtime.ts:966-1119 measures no structured extraction today; cycle.ts:123-184 constructs canned evidence. This task repairs those Fulcrum producer seams because otherwise UC-LIS-03 metrics would not represent model behavior.",
  "Zero output is an audit outcome, not source drift. Preserve it with zero attempt count and incomplete status instead of discarding it.",
  "Migration slot and shared runtime/CLI/test files require sequential landing before 025 and 026.",
  "Current live holocron_nonprod had zero sources on root verification; the fixture therefore cold-boots its own isolated database and imports five actual versioned source documents through the owned product import command. No assumption is made about why shared state changed.",
  "Read-only manifest preflight showed divergent→implementer. The owned instrumented per-call vocabulary adapter is required so this sprint measures the actual research roles that the operator swaps, without modifying global manifest configuration."
]
```

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-PLAT-028",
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
      "description": "GIVEN A real five-source pack and an empty capture ledger for the unique idempotency key exist. WHEN The operator runs the real capture producer and then reads its durable snapshot. THEN Capture sourceDigests equal the pinned five source hashes, every emitted response member has one stable attempt row, and real rejections remain in the count.",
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
        "id": "SC-FUL-PLAT-028-1",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-1",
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
                "Run `holo fulcrum:binding-capture show` with output-bound A and `--json`; independently read invocation/attempt rows for A.",
                "Parse archived raw response members independently and compare their invocation/ordinal IDs with the returned attempts; repeat the original run idempotency key."
              ]
            },
            "end_state": {
              "must_observe": [
                "`sourceDigests.length = 5` and every SHA-256 equals the corresponding original pinned source bytes.",
                "`attempts.length > 0` and the set of (invocationId, ordinal, payloadDigest) equals all emitted members, including rejected members.",
                "`replay.captureId = original.captureId`, replay runIds equal original runIds, and the invocation row count does not increase.",
                "At least one valid actual extracted finding creates or references a real `candidateId` scoped to the capture mission, and its linked claims/questions preserve that ID; the cold-start candidate count becomes greater than `0` through the product producer."
              ],
              "must_not_observe": [
                "`captureId` absent or a new capture/run created by the idempotent replay.",
                "Any emitted rejected member absent from `attempts`, or one fabricated attempt per invocation.",
                "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The capture writer is a no-op or disconnected from PostgreSQL.",
            "The producer counts calls or retrieval fixture claims instead of actual emitted members.",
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
      "description": "GIVEN A real one-token capture request and a separate real nonempty capture are available. WHEN The operator reads both captures after their actual provider calls finish. THEN The short response has one real invocation audit and zero emitted attempts with the actual error/status; the nonempty control still contains real attempts.",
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
        "id": "SC-FUL-PLAT-028-2",
        "use_case_ref": "UC-LIS-03",
        "ac_ref": "AC-2",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real holo CLI, isolated test-owned PostgreSQL, and actual fleet HTTP responses",
        "cases": [
          {
            "start_ref": "real_zero_emission",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Read the output-bound short-response captureId using `holo fulcrum:binding-capture show` with `--json`.",
                "Read the associated actual telemetry row and raw response; independently confirm there are zero complete emitted members."
              ]
            },
            "end_state": {
              "must_observe": [
                "`invocations.length = 1`, a nonempty telemetryId and responseDigest, and `attempts.length = 0`.",
                "`status = incomplete` when the actual raw output is empty or unparseable; its actual `empty` or `parse_error` reason is retained."
              ],
              "must_not_observe": [
                "`attempts.length = 1` fabricated for the one call.",
                "A missing capture/audit or a claimed measured rate for zero emissions.",
                "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
              ]
            }
          },
          {
            "start_ref": "real_completed_capture",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Read the real nonempty A capture through `holo fulcrum:binding-capture show` with `--json`."
              ]
            },
            "end_state": {
              "must_observe": [
                "`attempts.length > 0` equals actual emitted members from the archived responses."
              ],
              "must_not_observe": [
                "Every capture reduced to the same constant empty audit.",
                "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "Empty output discards the invocation or becomes one successful attempt.",
            "The product always returns a canned empty audit irrespective of actual output.",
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
      "description": "GIVEN P is a verified source pack and D2 is the actual distinct digest returned by the one-token settings pack. WHEN The operator requests capture of P while supplying D2 as the expected digest. THEN The command returns FULCRUM_PACK_DIGEST_MISMATCH, preserves P, and creates no new invocation for the rejected request.",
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
        "id": "SC-FUL-PLAT-028-3",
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
                "Create the real one-token settings pack and bind D2 to its returned digest; require `D2 != D`.",
                "Run `holo fulcrum:binding-capture run --mission s04-binding-proof --pack` with P, `--invocations 1 --idempotency-key s04-digest-reject --expect-pack-digest` with D2 and `--json`.",
                "Read the original P/A through the show commands and query the rejected idempotency key."
              ]
            },
            "end_state": {
              "must_observe": [
                "Nonzero exit and literal `FULCRUM_PACK_DIGEST_MISMATCH`.",
                "`original.packDigest = D` and `original.attempts.length > 0`; rejected-key invocation count equals `0`."
              ],
              "must_not_observe": [
                "A completed capture for `s04-digest-reject` or silent replacement of P by the different settings pack.",
                "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "Capture bypasses source/settings digest validation or mutates the pinned pack.",
            "Digest rejection occurs only after a model call.",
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
      "description": "GIVEN Real ASSAY and CHALLENGE response records and configured manifest diagnostics are available. WHEN The capture producer correlates the actual headers to the actual /model/info response. THEN Each successful invocation stores exactly one matching concrete served model and telemetry ID; configured aliases never substitute for missing provenance.",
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
        "id": "SC-FUL-PLAT-028-4",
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
                "Read the actual response headers and captured /model/info entry for each invocation in A.",
                "Independently match `x-litellm-model-id` to model_info.id and normalized `x-litellm-model-api-base` to litellm_params.api_base, then compare the command snapshot."
              ]
            },
            "end_state": {
              "must_observe": [
                "`binding.responseModelId` equals the actual response model-ID header and `binding.apiBase` equals the actual API-base header.",
                "`binding.servedModel` equals the matched concrete model entry; `binding.telemetryId` names the real call row.",
                "The actual `divergent.servedModel != convergent.servedModel` for every completed pair, with nonempty invocation IDs.",
                "Actual request model groups are `divergent` for ASSAY and `convergent` for CHALLENGE, even when configured diagnostic aliases are `implementer` or `reviewer`."
              ],
              "must_not_observe": [
                "Requested aliases `implementer`, `reviewer`, `divergent` or `convergent` accepted as the concrete identity without the matching provider entry.",
                "Random instance suffixes used to make equal actual models appear distinct.",
                "An empty `{}` response or unchanged start state that lacks the concrete result or typed error asserted above."
              ]
            }
          }
        ],
        "negative_control": {
          "would_fail_if": [
            "The capture copies configured modelRevision or the rewritten response model alias.",
            "Two equal served models pass because their request aliases or random IDs differ.",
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
      "description": "Capture sourceDigests equal the pinned five source hashes, every emitted response member has one stable attempt row, and real rejections remain in the count.",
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
      "description": "The short response has one real invocation audit and zero emitted attempts with the actual error/status; the nonempty control still contains real attempts.",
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
      "description": "The command returns FULCRUM_PACK_DIGEST_MISMATCH, preserves P, and creates no new invocation for the rejected request.",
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
      "description": "Each successful invocation stores exactly one matching concrete served model and telemetry ID; configured aliases never substitute for missing provenance.",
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
