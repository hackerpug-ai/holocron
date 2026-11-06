# CIR-002 — The circulating-link check: baseline comparison, withdrawn handling, figure checksums, exit codes

> Sprint: [`sprint-05-every-circulating-link-opens-on-the-new-archive-before-readers-are-sent-there`](./SPRINT.md) · Sequence: 5 · Wave: C
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** `reader:verify-circulating-tokens` refuses with `BASELINE_SAME_SERVER` when both readers stamp only `x-holocron-cache`, counts a withdrawn token as `missing` and exits 1, and records no figure checksum.

**Why it matters.** The gate's whole claim is that every live link still shows its document and figures, and every withdrawn link still shows the withdrawn page. None of those three is currently checked.

**Current.** `holo.ts` case `reader:verify-circulating-tokens` compares status/title/prose head only, with no figure comparison and no withdrawn classification.

**Desired.** The check compares each link's document by content, classifies withdrawn links as withdrawn (not missing), compares each figure's sha256, and reports `matched`/`mismatched` with distinct exit codes.

## CRITICAL CONSTRAINTS (Never tier)

- MUST compare a live link by its document identity and its figure bytes, never by status code alone.
- MUST classify a withdrawn token as `withdrawn` and compare it against the baseline's withdrawn page, never as `missing`.
- MUST refuse with `BASELINE_SAME_SERVER` when both sides resolve to the same host.
- MUST record each figure's sha256 and report a mismatch against the baseline's sha256.
- NEVER write the baseline file.

## SPECIFICATION

**Objective.** One command proves every circulating link still opens correctly on the target reader.

**Success state.** Against the rehearsal reader and the production baseline, the check prints `"matched": 67, "mismatched": 0` and exits 0; a single altered token exits 1 and names it.

## ACCEPTANCE CRITERIA

### AC-1 — Each live link's document and figures match the baseline by content [PRIMARY]

**GIVEN** a recorded baseline of live links

**WHEN** the check runs against the staging reader

**THEN** a matching live link reads `matched`; an altered document or figure reads `mismatched` and names the token

**Verify:** `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-05/reader-verify.test.ts`

**Scenario summary:** must observe: a changed figure sha256 yields `mismatched` for that token; must not observe / negative control: an unreachable reader exits 2 with a named error, not `matched`.

### AC-2 — A withdrawn link is classified as withdrawn, not missing

**GIVEN** a token the baseline records as withdrawn

**WHEN** the check runs against the staging reader

**THEN** that token reads `withdrawn` and `matched`, and the summary does not count it as `mismatched`

**Verify:** `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-05/reader-verify.test.ts`

**Scenario summary:** must observe: a withdrawn token never appears as `missing`; must not observe / negative control: a withdrawn token that serves a document reads `mismatched`.

### AC-3 — The check refuses to compare a reader against itself

**GIVEN** the baseline and reader are the same host

**WHEN** the check runs

**THEN** it prints `BASELINE_SAME_SERVER` and exits non-zero

**Verify:** `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-05/reader-verify.test.ts`

**Scenario summary:** must observe: the same host is detected; must not observe / negative control: two different hosts are accepted.

## TEST CRITERIA

| ID | Statement | AC |
|---|---|---|
| TC-1 | A changed figure sha256 marks that token mismatched. | AC-1 |
| TC-2 | A withdrawn token reads withdrawn and matched. | AC-2 |
| TC-3 | Same host refuses with BASELINE_SAME_SERVER. | AC-3 |
| TC-4 | Summary prints matched and mismatched counts. | AC-1 |

## READING LIST

- `packages/platform/src/cli/holo.ts`
- `packages/web/scripts/poll-circulating-token.sh`

## GUARDRAILS

**WRITE-ALLOWED:**
- `packages/platform/src/cli/holo.ts`
- `packages/platform/tests/integration/sprint-05/reader-verify.test.ts`

**WRITE-PROHIBITED:**
- `packages/web/**`

## CODE PATTERN

Extend the existing `case 'reader:verify-circulating-tokens'` block; keep its `--reader` and `--baseline` flags and add figure comparison and withdrawn classification.

## AGENT INSTRUCTIONS

1. Write the failing test named in the first AC's **Verify** line; run it and confirm it fails for the stated reason.
2. Implement the smallest change that makes the primary AC pass.
3. Make each remaining AC's test pass, one at a time.
4. Run the full verify command and paste its exit code in the handoff.

## VERIFICATION GATES

- `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-05/reader-verify.test.ts`

## AGENT ASSIGNMENT

planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
Rationale: the feature lives in this suite's package, so its planner owns the contract and its reviewer validates the proof.

## DEPENDENCIES

- **Depends on:** CIR-001 (link list), CIR-003 (staging reader)
- **Blocks:** see SPRINT.md dependency waves

## NOTES

Read-only. Exit codes: 0 all matched, 1 mismatch, 2 baseline unavailable, 3 same server.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "CIR-002",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "guardrails": {
    "write_allowed": [
      "packages/platform/src/cli/holo.ts",
      "packages/platform/tests/integration/sprint-05/reader-verify.test.ts"
    ],
    "write_prohibited": [
      "packages/web/**"
    ]
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "text": "Each live link's document and figures match the baseline by content",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-05/reader-verify.test.ts",
      "scenario": {
        "must_observe": "a changed figure sha256 yields `mismatched` for that token",
        "must_not_observe": "an unreachable reader exits 2 with a named error, not `matched`",
        "negative_control": "an unreachable reader exits 2 with a named error, not `matched`"
      }
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "text": "A withdrawn link is classified as withdrawn, not missing",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-05/reader-verify.test.ts",
      "scenario": {
        "must_observe": "a withdrawn token never appears as `missing`",
        "must_not_observe": "a withdrawn token that serves a document reads `mismatched`",
        "negative_control": "a withdrawn token that serves a document reads `mismatched`"
      }
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "text": "The check refuses to compare a reader against itself",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-05/reader-verify.test.ts",
      "scenario": {
        "must_observe": "the same host is detected",
        "must_not_observe": "two different hosts are accepted",
        "negative_control": "two different hosts are accepted"
      }
    }
  ]
}
-->
