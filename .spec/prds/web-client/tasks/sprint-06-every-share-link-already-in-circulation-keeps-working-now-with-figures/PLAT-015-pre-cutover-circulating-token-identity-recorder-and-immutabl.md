# TASK: PLAT-015 — Pre-cutover circulating-token identity recorder and immutable-baseline comparator

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** mastra-implementer · **Type:** INFRA · **Points:** 3 · **Wave:** B
> **Status:** ✅ Completed
> **Commit:** 3b408a7ac7526d59481e32fbbef0156b59a57591
> **Priority:** P0 · **Assignee:** mastra-implementer · **Proposed by:** mastra-planner
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

Add `reader:record-circulating-tokens`, which fetches each token from a named reader base URL and writes one immutable record of `{token, status, title, prose_head_sha256, served_by}`; and `reader:verify-circulating-tokens`, which loads such a baseline and re-fetches every token from a SECOND reader, reporting matched/mismatched per token and failing closed on a baseline it must not trust.

## Why

AC-1's headline claim is that EVERY token minted before the rewrite still resolves to the same document — the plural IS the claim, and gate step 22 proves exactly one. There is also no id to compare: `article.ts:34-46` selects none, so identity has to be title plus a prose fingerprint. And the comparison can never be byte-wise, because the incumbent proxies origin HTML while the successor serves a Next render — the bodies differ by design and only the document's identity survives the change of renderer.

## How to verify

- **AC-1:** `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t "PLAT-015 AC-1"` — exit 0, 1 passed
- **AC-2:** `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t "PLAT-015 AC-2"` — exit 0, 1 passed
- **AC-3:** `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t "PLAT-015 AC-3"` — exit 0, 1 passed
- **AC-4:** `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t "PLAT-015 AC-4"` — exit 0, 1 passed

## Scope

**WRITE-ALLOWED:**

- `packages/platform/src/web/circulating-tokens.ts`
- `packages/platform/tests/integration/sprint06-circulating-tokens.test.ts`
- `packages/platform/src/cli/holo.ts`

**WRITE-PROHIBITED:**

- packages/platform/src/db/seed-e2e.ts — PLAT-014's
- packages/web/scripts/capture-circulating-baseline.sh — EDGE-006's
- Any file not explicitly listed in WRITE-ALLOWED

## CRITICAL CONSTRAINTS (Never tier)

- MUST fail closed with `BASELINE_SAME_SERVER` when the baseline's `served_by` equals the reader now under test. This is the guard that makes the command honest: without it the whole record-then-verify cycle could be run AFTER the cutover, from the rewritten Worker to itself, and would report a cheerful `matched: N` while proving nothing. The before/after axis must be structurally enforced, not left to operator discipline.

- NEVER write the baseline file from the verify path, under any condition. The baseline is OUTPUT of `record` and INPUT to `verify`. Re-deriving it from the system under test makes the comparison unconditionally true.

- MUST derive `served_by` SOLELY from the presence of the `x-holocron-cache` response header — orchestrator-verified: the incumbent never emits it, `proxy.ts` always does. A flag-supplied `served_by` lets a baseline claim `legacy` while the rewritten Worker answered.

- MUST compare IDENTITY, never bytes: status, title and a sha256 over the first 240 whitespace-normalised characters of served prose. A byte comparison would mismatch every token purely because the renderer changed, so a passing byte-wise run would mean the comparison was stubbed out.

- NEVER construct, read or log a CF Access header. This command reads ONLY the public reader, which needs no credential.

- NEVER inspect, report or reason about the length or format of any credential value anywhere in this module. This is a direct correction of a diagnosis that was floated and proved WRONG during planning: the CF Access client secret is 54 characters, not 64 hex, and it works. A length heuristic would send an operator to rotate a perfectly good credential. The real failure mode is 'not accepted by the Access policy'.

- NEVER mock fetch or stub a reader response in any test that claims to verify behaviour — a mocked recorder would write 12 records with both readers stopped.

- STRICTLY: corpus discovery is NOT duplicated. The live token list comes from gate step 17's `zone-baseline.json` via `--from-zone-baseline`; this task consumes it rather than re-deriving it.

## SPECIFICATION

**Objective.** A before/after identity oracle for circulating links that cannot be run against itself and cannot re-author its own baseline.

**Success state.** `record` against the incumbent writes 12 records all `served_by: legacy`; `verify` against the rewritten Worker reports `matched: 12, mismatched: 0, baseline_rewritten: false` and leaves the baseline byte-identical; a real withdrawal of one token flips it to `matched: 11, mismatched: 1` with reason `TOKEN_NOT_FOUND` and a nonzero exit.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — PRIMARY

GIVEN both readers running over the same seeded corpus WHEN `reader:record-circulating-tokens` runs against each in turn THEN it writes one immutable identity record per token, and `served_by` reads `legacy` from the incumbent and `rewritten` from the successor while the twelve titles are identical across both runs.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/platform/tests/integration/sprint06-circulating-tokens.test.ts`
- **TEST_FUNCTION:** `PLAT-015 AC-1: record captures identity and attributes the serving worker from x-holocron-cache`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the real incumbent reader under `wrangler dev` and the real rewritten Worker on 127.0.0.1:8788, both over the real Hono origin and real Postgres
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t "PLAT-015 AC-1"`
- **GATE STEPS:** 17

**SCENARIO**

```json
{
  "id": "PLAT-015/record-captures-identity-and-attributes-the-serving-worker",
  "primary": true,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "two real readers over one real origin and one real Postgres",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "fetch is mocked, so the recorder writes 12 records without a single real HTTP hop and the run passes with both readers stopped",
      "`served_by` is hardcoded from a flag instead of read from the response headers, so a baseline can claim `legacy` while the rewritten Worker answered",
      "the prose fingerprint is omitted, so an empty 200 carrying 0 characters of copy records the same identity as a full document"
    ]
  },
  "evidence": {
    "artifact_type": "file_artifact",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "two-reader-local-stack",
      "action": {
        "actor": "cli",
        "steps": [
          "Run `reader:record-circulating-tokens --reader <incumbent base URL> --tokens-stdin` piping the twelve circulating tokens",
          "Read the written JSON file"
        ]
      },
      "end_state": {
        "must_observe": [
          "`\"recorded\": 12` and `\"missing\": 0` on stdout",
          "all `12` records carry `\"status\": 200`",
          "all `12` records carry `\"served_by\": \"legacy\"`",
          "every `prose_head_sha256` is `64` hex characters and at least `2` distinct values appear across the twelve"
        ],
        "must_not_observe": [
          "`0` records written, or a file containing an empty array",
          "any record with `\"served_by\": \"rewritten\"` from the incumbent",
          "a title of `\"\"` on any record"
        ]
      }
    },
    {
      "start_ref": "two-reader-local-stack",
      "action": {
        "actor": "cli",
        "steps": [
          "Run the same command against `http://127.0.0.1:8788`"
        ]
      },
      "end_state": {
        "must_observe": [
          "all `12` records carry `\"served_by\": \"rewritten\"`",
          "the `12` titles are identical to the incumbent run's titles, `0` differences"
        ],
        "must_not_observe": [
          "any record with `\"served_by\": \"legacy\"` from the rewritten Worker",
          "`0` matching titles between the two runs"
        ]
      }
    }
  ]
}
```

### AC-2

GIVEN an incumbent baseline WHEN `reader:verify-circulating-tokens` re-fetches from the rewritten Worker THEN it reports 12/12 matched with `baseline_rewritten: false` and leaves the file byte-identical; and after ONE real withdrawal it reports 11 matched / 1 mismatched with reason `TOKEN_NOT_FOUND` and a nonzero exit.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/platform/tests/integration/sprint06-circulating-tokens.test.ts`
- **TEST_FUNCTION:** `PLAT-015 AC-2: verify compares an incumbent baseline against the rewritten reader and detects a withdrawn token`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the real incumbent reader, the real rewritten Worker, and the real MCP gateway for the withdrawal, over real Postgres
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t "PLAT-015 AC-2"`
- **GATE STEPS:** 17, 22

**SCENARIO**

```json
{
  "id": "PLAT-015/verify-detects-a-link-that-stopped-resolving-across-the-change-of-reader",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "two real readers, the real MCP gateway, one real Postgres",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the comparator is byte-wise, so every token mismatches purely because the incumbent proxies origin HTML while the successor renders it \u2014 a green run would be impossible and a passing one would mean the comparison was stubbed out",
      "the mismatch path is a no-op, so a token withdrawn through the real API is still reported matched and a dead link passes the sprint",
      "verify re-derives the baseline from the reader under test instead of loading the recorded file, making the comparison unconditionally true"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "incumbent-baseline-file",
      "action": {
        "actor": "cli",
        "steps": [
          "Run `reader:verify-circulating-tokens --reader http://127.0.0.1:8788 --baseline <file> --json`"
        ]
      },
      "end_state": {
        "must_observe": [
          "`\"compared\": 12`, `\"matched\": 12`, `\"mismatched\": 0`",
          "`\"baseline_rewritten\": false`",
          "`\"served_by\": \"rewritten\"`",
          "the baseline file's sha256 is byte-identical before and after the run, `0` bytes changed"
        ],
        "must_not_observe": [
          "`\"matched\": 0`",
          "`\"baseline_rewritten\": true`",
          "a mismatch attributed to differing response bytes rather than differing identity"
        ]
      }
    },
    {
      "start_ref": "one-token-revoked",
      "action": {
        "actor": "cli",
        "steps": [
          "Withdraw exactly one circulating token through `tools/call unshare_document` on the real `POST /mcp`",
          "Re-run verify with the same untouched incumbent baseline"
        ]
      },
      "end_state": {
        "must_observe": [
          "`\"matched\": 11` and `\"mismatched\": 1`",
          "the single mismatch names the withdrawn token and a reason of `TOKEN_NOT_FOUND`",
          "the process exits with status `1`",
          "`\"baseline_rewritten\": false` still"
        ],
        "must_not_observe": [
          "`\"mismatched\": 0` while a token is genuinely withdrawn",
          "an exit status of `0` on a mismatched run",
          "the baseline file rewritten to hide the difference"
        ]
      }
    }
  ]
}
```

### AC-3

GIVEN a baseline verify must not trust WHEN verify runs THEN it fails closed with a distinct named error for each case: `BASELINE_MISSING`, `BASELINE_CORRUPT`, and `BASELINE_SAME_SERVER` when the baseline's `served_by` equals the reader under test.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/platform/tests/integration/sprint06-circulating-tokens.test.ts`
- **TEST_FUNCTION:** `PLAT-015 AC-3: verify refuses an absent, corrupt, or same-server baseline`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the real rewritten Worker on 127.0.0.1:8788 plus real files on the real filesystem
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t "PLAT-015 AC-3"`
- **GATE STEPS:** 22

**SCENARIO**

```json
{
  "id": "PLAT-015/verify-refuses-a-baseline-it-cannot-trust",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "the real rewritten Worker and the real filesystem",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the same-server guard is absent, so a baseline recorded from the rewritten Worker verifies against the rewritten Worker and reports matched with no cutover having happened",
      "a missing baseline is silently treated as an empty set, so the run reports `compared: 0` and exits 0",
      "a corrupt file is caught by a bare catch that returns success"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "two-reader-local-stack",
      "action": {
        "actor": "cli",
        "steps": [
          "Record a baseline FROM http://127.0.0.1:8788",
          "Run verify against that same 127.0.0.1:8788 using it"
        ]
      },
      "end_state": {
        "must_observe": [
          "the run exits with status `1` and prints `BASELINE_SAME_SERVER`",
          "the message names both the baseline's `served_by` and the reader's, `2` values"
        ],
        "must_not_observe": [
          "a `\"matched\"` count above `0`",
          "an exit status of `0`",
          "an empty error message"
        ]
      }
    },
    {
      "start_ref": "two-reader-local-stack",
      "action": {
        "actor": "cli",
        "steps": [
          "Run verify pointing at a path that does not exist",
          "Run verify against a file containing the literal text `not json`"
        ]
      },
      "end_state": {
        "must_observe": [
          "the first run exits `1` printing `BASELINE_MISSING` and naming the exact path",
          "the second run exits `1` printing `BASELINE_CORRUPT`",
          "`2` distinct error codes across the two runs"
        ],
        "must_not_observe": [
          "`\"compared\": 0` reported as a success",
          "an exit status of `0` on either run",
          "a stack trace with no named error code"
        ]
      }
    }
  ]
}
```

### AC-4

GIVEN the module's exported error set WHEN it is read and an unreachable port is fetched THEN the vocabulary is exactly six codes — `ORIGIN_UNREACHABLE`, `TOKEN_NOT_FOUND`, `IDENTITY_MISMATCH`, `BASELINE_MISSING`, `BASELINE_CORRUPT`, `BASELINE_SAME_SERVER` — and no code path inspects the length or format of any credential value.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/platform/tests/integration/sprint06-circulating-tokens.test.ts`
- **TEST_FUNCTION:** `PLAT-015 AC-4: the error vocabulary is closed and carries no length-based diagnosis`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the module's exported error-code set plus a real TCP connection refusal on a closed 127.0.0.1 port
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t "PLAT-015 AC-4"`
- **GATE STEPS:** 18

**SCENARIO**

```json
{
  "id": "PLAT-015/the-error-vocabulary-is-closed-and-credential-blind",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "the module's own exported constant plus a real closed-port fetch",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "a length or format check on a credential survives in the source, sending an operator to rotate a working credential \u2014 the exact wrong diagnosis floated during planning, where a 54-character secret was called malformed against an imagined 64-hex norm and then proved to work",
      "an unreachable origin is reported as TOKEN_NOT_FOUND, conflating 'the reader is down' with 'the link is dead'",
      "the error set is open-ended, so an unnamed failure surfaces as a stack trace",
      "the error path is stubbed to return one generic message, so a credential value could still leak through an unchanged real code path that nothing exercises"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "two-reader-local-stack",
      "action": {
        "actor": "cli",
        "steps": [
          "Record against a closed local port",
          "Read the module's exported error-code constant and grep the source for length or format checks on credential values"
        ]
      },
      "end_state": {
        "must_observe": [
          "the closed-port run exits `1` printing `ORIGIN_UNREACHABLE`",
          "the exported error-code set contains exactly the `6` named codes",
          "`0` occurrences of a credential length or format check in the module source"
        ],
        "must_not_observe": [
          "a closed port reported as `TOKEN_NOT_FOUND`",
          "any 7th error code",
          "any string mentioning a credential's character count",
          "an empty error code, or no code at all on a failure path"
        ]
      }
    }
  ]
}
```

## TEST CRITERIA

| ID | Maps to | Boolean statement | Verify |
|----|---------|-------------------|--------|
| TC-1 | AC-1 | Recording the twelve from the local incumbent yields 12 records, all status 200, all served_by legacy, every fingerprint 64 hex, at least 2 distinct. | `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t "PLAT-015 AC-1"` |
| TC-2 | AC-1 | Recording the same twelve from 127.0.0.1:8788 yields all served_by rewritten with titles identical to the incumbent run. | `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t "PLAT-015 AC-1"` |
| TC-3 | AC-1 | --from-zone-baseline reads a zone-baseline.json of the gate step 17 shape and records exactly its token list, re-deriving nothing. | `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t "PLAT-015 AC-1"` |
| TC-4 | AC-2 | Incumbent baseline vs rewritten Worker: 12/12 matched, 0 mismatched, baseline_rewritten false, baseline byte-identical after. | `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t "PLAT-015 AC-2"` |
| TC-5 | AC-2 | One real withdrawal yields matched 11 / mismatched 1 with reason TOKEN_NOT_FOUND and a nonzero exit. | `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t "PLAT-015 AC-2"` |
| TC-6 | AC-3 | A baseline recorded from 127.0.0.1:8788 and verified against 127.0.0.1:8788 exits 1 with BASELINE_SAME_SERVER and reports zero matches. | `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t "PLAT-015 AC-3"` |
| TC-7 | AC-3 | An absent path exits 1 with BASELINE_MISSING naming the path; a file containing 'not json' exits 1 with BASELINE_CORRUPT. | `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t "PLAT-015 AC-3"` |
| TC-8 | AC-4 | A closed port yields ORIGIN_UNREACHABLE; the exported code set is exactly six with no length check anywhere in source. | `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t "PLAT-015 AC-4"` |

## READING LIST

- `packages/platform/src/cutover/article-baseline.ts` — The never-re-author-from-the-SUT discipline this task applies to a reader instead of a migration fence. Read it, then deliberately do NOT couple to its FENCE_NOT_ARMED machinery.
- `packages/web/proxy.ts:198-230` — Where `x-holocron-cache` is stamped — the only reliable discriminator between the two readers.
- `packages/platform/src/http/article.ts:34-46` — Proof that no document id is selected, which is why identity must be title plus prose fingerprint.
- `vitest.workspace.ts:77,120` — Why this test lives in tests/integration and NOT under src/web — line 77 puts src/web/**/*.test.ts in the UNIT lane, which would make a real-service test a hierarchy violation.
- `packages/platform/tests/integration/` — The integration-lane placement precedent: 136 of the 285 files here already carry a `sprintNN-` filename prefix (`sprint14-*`, `sprint17-*`, `sprint19-*`, ...). That prefix, not a `sprint-NN/` subdirectory, is how this runner-owned lane separates sprints. NOTE: `sprint06-share-url-lockstep.test.ts` is MCP-005's NEW file this sprint, not an existing precedent — read the directory, not that file.

## DESIGN

**Pattern.** Record/verify as two subcommands over one module, with the baseline file as the only channel between them and a structural refusal to run the pair against a single server.

**Anti-pattern.** Re-deriving the baseline inside verify 'for convenience'. That makes the comparison unconditionally true and the whole command theatre.

**Interaction notes.**

- DELIBERATE WRITE-SET DEVIATION, flagged not silent: the staged proposal placed the test at `packages/platform/src/web/circulating-tokens.test.ts`. `vitest.workspace.ts:77` includes `packages/platform/src/web/**/*.test.ts` in the UNIT lane, so a real-service test there would run as a unit test — a testing-hierarchy violation and a scenario-validator CRITICAL for a PRIMARY unit scenario. The test therefore lives at `packages/platform/tests/integration/sprint06-circulating-tokens.test.ts`. The module path is unchanged.
- Gate step 17 runs `packages/web/scripts/capture-circulating-baseline.sh` (EDGE-006's) and writes zone-baseline.json. This task CONSUMES its token list via `--from-zone-baseline` and must not re-derive it. The JSON shape depended upon is at minimum a `tokens[]` array and a `gateToken` string.

## AGENT INSTRUCTIONS (TDD flow per AC)

For each AC in order: write the failing assertion FIRST, capture the RED log under `.tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/e2e-evidence/`, then implement the minimum that turns it green, then refactor. A file-absence failure (`no tests found`, `MODULE_NOT_FOUND`) is NOT an accepted RED proof — the assertion must fail on a VALUE.

**RED PROOF.** Author the integration file FIRST with all four cases intact and run it before the module exists. A `MODULE_NOT_FOUND` is a FILE-ABSENCE failure and is NOT accepted as the behavioural red proof — record it as such. The accepted behavioural RED is AC-3's same-server case authored against a stub that lacks the guard: it reports `matched: 12` where the AC demands exit 1 with `BASELINE_SAME_SERVER`, which is the defect this task exists to make impossible. Capture to `.tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/e2e-evidence/PLAT-015.red.log`.

## VERIFICATION GATES

- **record + verify integration suite:** `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts` — exit 0, 4 passed
- **CLI registration:** `bun packages/platform/src/cli/holo.ts reader:verify-circulating-tokens --help` — exit 0; usage names --reader, --baseline, --json
- **typecheck:** `pnpm --filter platform typecheck` — exit 0

## REVIEW CRITERIA

- Confirm `verify` CANNOT write the baseline file on any path — grep for a write call inside the verify code path and expect zero.
- Confirm `BASELINE_SAME_SERVER` fires on served_by equality. Without it the entire command can be run after the cutover and report a meaningless pass.
- Confirm `served_by` is read from the `x-holocron-cache` header and is not settable by flag.
- Confirm the comparison is identity (status + title + prose fingerprint), never bytes — a byte comparison cannot pass across a renderer change and a passing one means it was stubbed.
- Confirm zero credential length or format checks anywhere in the module. A 54-character CF Access secret is valid in this account and a length heuristic would misdiagnose it.
- Confirm the test file is in the integration lane, not under src/web where vitest.workspace.ts:77 would run it as a unit test.

## DEPENDENCIES

- **Depends on:** PLAT-014
- **Blocks:** READ06-001

## NOTES

- This task is bound to gate steps 17 and 22. It was DARK in the first committed SPRINT.md — it appeared in zero `exercises:` annotations while the file claimed `0 dark`. The platform lens caught it during expansion and the annotations were corrected.

## REQUIREMENT-CONTRACT v1 (machine-readable)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "PLAT-015",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "two-reader-local-stack": {
      "description": "Both readers running locally over the same seeded Postgres: the incumbent from packages/docs-reader under `wrangler dev` pointed at the local origin, and the rewritten Worker built and served on 127.0.0.1:8788.",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --reset --json` has run, `\"documents\": 19`, 12 circulating tokens public",
        "the real Hono origin answers on 127.0.0.1:4111",
        "the incumbent reader answers `/d/<token>` and emits NO `x-holocron-cache` header",
        "the rewritten Worker answers `/d/<token>` on 127.0.0.1:8788 and stamps `x-holocron-cache`"
      ]
    },
    "incumbent-baseline-file": {
      "description": "A baseline recorded from the incumbent reader before any route change, holding one identity record per circulating token.",
      "seed_method": "recorded_external",
      "records": [
        "12 records, each with `\"status\": 200`, a non-empty title and a 64-character `prose_head_sha256`",
        "every record carries `\"served_by\": \"legacy\"`",
        "the file's sha256 is captured before verify runs so a rewrite can be detected"
      ]
    },
    "one-token-revoked": {
      "description": "The same seeded corpus after exactly one circulating token has been withdrawn through the real platform API.",
      "seed_method": "public_api",
      "records": [
        "`tools/call unshare_document` over `POST /mcp` has set `is_public = false` and nulled the token for 1 of the 12",
        "the other 11 are still public and unchanged"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN both readers running over the same seeded corpus WHEN `reader:record-circulating-tokens` runs against each in turn THEN it writes one immutable identity record per token, and `served_by` reads `legacy` from the incumbent and `rewritten` from the successor while the twelve titles are identical across both runs.",
      "flow_ref": null,
      "test_file": "packages/platform/tests/integration/sprint06-circulating-tokens.test.ts",
      "test_function": "PLAT-015 AC-1: record captures identity and attributes the serving worker from x-holocron-cache",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t \"PLAT-015 AC-1\"",
      "test_tier": "integration",
      "verification_service": "the real incumbent reader under `wrangler dev` and the real rewritten Worker on 127.0.0.1:8788, both over the real Hono origin and real Postgres",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "id": "PLAT-015/record-captures-identity-and-attributes-the-serving-worker",
        "primary": true,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "two real readers over one real origin and one real Postgres",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "fetch is mocked, so the recorder writes 12 records without a single real HTTP hop and the run passes with both readers stopped",
            "`served_by` is hardcoded from a flag instead of read from the response headers, so a baseline can claim `legacy` while the rewritten Worker answered",
            "the prose fingerprint is omitted, so an empty 200 carrying 0 characters of copy records the same identity as a full document"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "two-reader-local-stack",
            "action": {
              "actor": "cli",
              "steps": [
                "Run `reader:record-circulating-tokens --reader <incumbent base URL> --tokens-stdin` piping the twelve circulating tokens",
                "Read the written JSON file"
              ]
            },
            "end_state": {
              "must_observe": [
                "`\"recorded\": 12` and `\"missing\": 0` on stdout",
                "all `12` records carry `\"status\": 200`",
                "all `12` records carry `\"served_by\": \"legacy\"`",
                "every `prose_head_sha256` is `64` hex characters and at least `2` distinct values appear across the twelve"
              ],
              "must_not_observe": [
                "`0` records written, or a file containing an empty array",
                "any record with `\"served_by\": \"rewritten\"` from the incumbent",
                "a title of `\"\"` on any record"
              ]
            }
          },
          {
            "start_ref": "two-reader-local-stack",
            "action": {
              "actor": "cli",
              "steps": [
                "Run the same command against `http://127.0.0.1:8788`"
              ]
            },
            "end_state": {
              "must_observe": [
                "all `12` records carry `\"served_by\": \"rewritten\"`",
                "the `12` titles are identical to the incumbent run's titles, `0` differences"
              ],
              "must_not_observe": [
                "any record with `\"served_by\": \"legacy\"` from the rewritten Worker",
                "`0` matching titles between the two runs"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN an incumbent baseline WHEN `reader:verify-circulating-tokens` re-fetches from the rewritten Worker THEN it reports 12/12 matched with `baseline_rewritten: false` and leaves the file byte-identical; and after ONE real withdrawal it reports 11 matched / 1 mismatched with reason `TOKEN_NOT_FOUND` and a nonzero exit.",
      "flow_ref": null,
      "test_file": "packages/platform/tests/integration/sprint06-circulating-tokens.test.ts",
      "test_function": "PLAT-015 AC-2: verify compares an incumbent baseline against the rewritten reader and detects a withdrawn token",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t \"PLAT-015 AC-2\"",
      "test_tier": "integration",
      "verification_service": "the real incumbent reader, the real rewritten Worker, and the real MCP gateway for the withdrawal, over real Postgres",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "id": "PLAT-015/verify-detects-a-link-that-stopped-resolving-across-the-change-of-reader",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "two real readers, the real MCP gateway, one real Postgres",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the comparator is byte-wise, so every token mismatches purely because the incumbent proxies origin HTML while the successor renders it \u2014 a green run would be impossible and a passing one would mean the comparison was stubbed out",
            "the mismatch path is a no-op, so a token withdrawn through the real API is still reported matched and a dead link passes the sprint",
            "verify re-derives the baseline from the reader under test instead of loading the recorded file, making the comparison unconditionally true"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "incumbent-baseline-file",
            "action": {
              "actor": "cli",
              "steps": [
                "Run `reader:verify-circulating-tokens --reader http://127.0.0.1:8788 --baseline <file> --json`"
              ]
            },
            "end_state": {
              "must_observe": [
                "`\"compared\": 12`, `\"matched\": 12`, `\"mismatched\": 0`",
                "`\"baseline_rewritten\": false`",
                "`\"served_by\": \"rewritten\"`",
                "the baseline file's sha256 is byte-identical before and after the run, `0` bytes changed"
              ],
              "must_not_observe": [
                "`\"matched\": 0`",
                "`\"baseline_rewritten\": true`",
                "a mismatch attributed to differing response bytes rather than differing identity"
              ]
            }
          },
          {
            "start_ref": "one-token-revoked",
            "action": {
              "actor": "cli",
              "steps": [
                "Withdraw exactly one circulating token through `tools/call unshare_document` on the real `POST /mcp`",
                "Re-run verify with the same untouched incumbent baseline"
              ]
            },
            "end_state": {
              "must_observe": [
                "`\"matched\": 11` and `\"mismatched\": 1`",
                "the single mismatch names the withdrawn token and a reason of `TOKEN_NOT_FOUND`",
                "the process exits with status `1`",
                "`\"baseline_rewritten\": false` still"
              ],
              "must_not_observe": [
                "`\"mismatched\": 0` while a token is genuinely withdrawn",
                "an exit status of `0` on a mismatched run",
                "the baseline file rewritten to hide the difference"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN a baseline verify must not trust WHEN verify runs THEN it fails closed with a distinct named error for each case: `BASELINE_MISSING`, `BASELINE_CORRUPT`, and `BASELINE_SAME_SERVER` when the baseline's `served_by` equals the reader under test.",
      "flow_ref": null,
      "test_file": "packages/platform/tests/integration/sprint06-circulating-tokens.test.ts",
      "test_function": "PLAT-015 AC-3: verify refuses an absent, corrupt, or same-server baseline",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t \"PLAT-015 AC-3\"",
      "test_tier": "integration",
      "verification_service": "the real rewritten Worker on 127.0.0.1:8788 plus real files on the real filesystem",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "id": "PLAT-015/verify-refuses-a-baseline-it-cannot-trust",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "the real rewritten Worker and the real filesystem",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the same-server guard is absent, so a baseline recorded from the rewritten Worker verifies against the rewritten Worker and reports matched with no cutover having happened",
            "a missing baseline is silently treated as an empty set, so the run reports `compared: 0` and exits 0",
            "a corrupt file is caught by a bare catch that returns success"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "two-reader-local-stack",
            "action": {
              "actor": "cli",
              "steps": [
                "Record a baseline FROM http://127.0.0.1:8788",
                "Run verify against that same 127.0.0.1:8788 using it"
              ]
            },
            "end_state": {
              "must_observe": [
                "the run exits with status `1` and prints `BASELINE_SAME_SERVER`",
                "the message names both the baseline's `served_by` and the reader's, `2` values"
              ],
              "must_not_observe": [
                "a `\"matched\"` count above `0`",
                "an exit status of `0`",
                "an empty error message"
              ]
            }
          },
          {
            "start_ref": "two-reader-local-stack",
            "action": {
              "actor": "cli",
              "steps": [
                "Run verify pointing at a path that does not exist",
                "Run verify against a file containing the literal text `not json`"
              ]
            },
            "end_state": {
              "must_observe": [
                "the first run exits `1` printing `BASELINE_MISSING` and naming the exact path",
                "the second run exits `1` printing `BASELINE_CORRUPT`",
                "`2` distinct error codes across the two runs"
              ],
              "must_not_observe": [
                "`\"compared\": 0` reported as a success",
                "an exit status of `0` on either run",
                "a stack trace with no named error code"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the module's exported error set WHEN it is read and an unreachable port is fetched THEN the vocabulary is exactly six codes \u2014 `ORIGIN_UNREACHABLE`, `TOKEN_NOT_FOUND`, `IDENTITY_MISMATCH`, `BASELINE_MISSING`, `BASELINE_CORRUPT`, `BASELINE_SAME_SERVER` \u2014 and no code path inspects the length or format of any credential value.",
      "flow_ref": null,
      "test_file": "packages/platform/tests/integration/sprint06-circulating-tokens.test.ts",
      "test_function": "PLAT-015 AC-4: the error vocabulary is closed and carries no length-based diagnosis",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t \"PLAT-015 AC-4\"",
      "test_tier": "integration",
      "verification_service": "the module's exported error-code set plus a real TCP connection refusal on a closed 127.0.0.1 port",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "id": "PLAT-015/the-error-vocabulary-is-closed-and-credential-blind",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "the module's own exported constant plus a real closed-port fetch",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "a length or format check on a credential survives in the source, sending an operator to rotate a working credential \u2014 the exact wrong diagnosis floated during planning, where a 54-character secret was called malformed against an imagined 64-hex norm and then proved to work",
            "an unreachable origin is reported as TOKEN_NOT_FOUND, conflating 'the reader is down' with 'the link is dead'",
            "the error set is open-ended, so an unnamed failure surfaces as a stack trace",
            "the error path is stubbed to return one generic message, so a credential value could still leak through an unchanged real code path that nothing exercises"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "two-reader-local-stack",
            "action": {
              "actor": "cli",
              "steps": [
                "Record against a closed local port",
                "Read the module's exported error-code constant and grep the source for length or format checks on credential values"
              ]
            },
            "end_state": {
              "must_observe": [
                "the closed-port run exits `1` printing `ORIGIN_UNREACHABLE`",
                "the exported error-code set contains exactly the `6` named codes",
                "`0` occurrences of a credential length or format check in the module source"
              ],
              "must_not_observe": [
                "a closed port reported as `TOKEN_NOT_FOUND`",
                "any 7th error code",
                "any string mentioning a credential's character count",
                "an empty error code, or no code at all on a failure path"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "Recording the twelve from the local incumbent yields 12 records, all status 200, all served_by legacy, every fingerprint 64 hex, at least 2 distinct.",
      "maps_to_ac": "AC-1",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t \"PLAT-015 AC-1\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "Recording the same twelve from 127.0.0.1:8788 yields all served_by rewritten with titles identical to the incumbent run.",
      "maps_to_ac": "AC-1",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t \"PLAT-015 AC-1\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "--from-zone-baseline reads a zone-baseline.json of the gate step 17 shape and records exactly its token list, re-deriving nothing.",
      "maps_to_ac": "AC-1",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t \"PLAT-015 AC-1\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "Incumbent baseline vs rewritten Worker: 12/12 matched, 0 mismatched, baseline_rewritten false, baseline byte-identical after.",
      "maps_to_ac": "AC-2",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t \"PLAT-015 AC-2\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "One real withdrawal yields matched 11 / mismatched 1 with reason TOKEN_NOT_FOUND and a nonzero exit.",
      "maps_to_ac": "AC-2",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t \"PLAT-015 AC-2\""
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "A baseline recorded from 127.0.0.1:8788 and verified against 127.0.0.1:8788 exits 1 with BASELINE_SAME_SERVER and reports zero matches.",
      "maps_to_ac": "AC-3",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t \"PLAT-015 AC-3\""
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "description": "An absent path exits 1 with BASELINE_MISSING naming the path; a file containing 'not json' exits 1 with BASELINE_CORRUPT.",
      "maps_to_ac": "AC-3",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t \"PLAT-015 AC-3\""
    },
    {
      "id": "TC-8",
      "type": "test_criterion",
      "description": "A closed port yields ORIGIN_UNREACHABLE; the exported code set is exactly six with no length check anywhere in source.",
      "maps_to_ac": "AC-4",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts -t \"PLAT-015 AC-4\""
    }
  ]
}
-->
