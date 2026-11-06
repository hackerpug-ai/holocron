# CIR-009 — The full link verification suite: 67-token parity, figures, withdrawn and never-minted

> Sprint: [`sprint-05-every-circulating-link-opens-on-the-new-archive-before-readers-are-sent-there`](./SPRINT.md) · Sequence: 5 · Wave: D
> AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> POINTS: 8 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: nextjs-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

Proposed By: nextjs-planner

## BACKGROUND

**Problem.** No end-to-end suite proves the whole gate: 67 tokens, figures, withdrawn and never-minted, against a real reader.

**Why it matters.** Per-task checks can all pass while the composed journey fails; the sprint's promise is the composed journey.

**Current.** No such suite exists.

**Desired.** One e2e suite drives the staging reader with a fixture of live, figure-bearing and withdrawn tokens and asserts 67-token parity and the never-minted page.

## CRITICAL CONSTRAINTS (Never tier)

- MUST run against a real deployed or locally bound reader, not a mocked fetch.
- MUST assert the summary counts and the exit code, not only individual responses.
- MUST include at least one figure-bearing live token and one withdrawn token.
- NEVER assert a passing run without the real reader.

## SPECIFICATION

**Objective.** The composed journey is proven end to end.

**Success state.** The suite passes against the staging reader and fails when one token is altered.

## ACCEPTANCE CRITERIA

### AC-1 — The full link set verifies with matched=67 and mismatched=0 [PRIMARY]

**GIVEN** a reader bound to the archive and the recorded baseline

**WHEN** the suite runs the check

**THEN** the summary reads matched 67 mismatched 0 and the suite passes

**Verify:** `pnpm -C packages/web exec playwright test e2e/sprint-05/verify-circulating.e2e.spec.ts`

**Scenario summary:** must observe: the summary counts are asserted; must not observe / negative control: one altered token makes the suite fail.

## TEST CRITERIA

| ID | Statement | AC |
|---|---|---|
| TC-1 | Summary asserts matched=67. | AC-1 |
| TC-2 | One altered token fails the suite. | AC-1 |
| TC-3 | Never-minted token answers the withdrawn page. | AC-1 |

## READING LIST

- `packages/web/lib/public-reader/origin.ts`
- `packages/web/scripts/poll-circulating-token.sh`
- `packages/web/lib/share-token.ts`

## GUARDRAILS

**WRITE-ALLOWED:**
- `packages/web/e2e/sprint-05/verify-circulating.e2e.spec.ts`

**WRITE-PROHIBITED:**
- `packages/archive/**`
- `packages/platform/**`

## CODE PATTERN

Use the existing Playwright e2e layout in `packages/web/e2e/` and the repo's e2e harness.

## AGENT INSTRUCTIONS

1. Write the failing test named in the first AC's **Verify** line; run it and confirm it fails for the stated reason.
2. Implement the smallest change that makes the primary AC pass.
3. Make each remaining AC's test pass, one at a time.
4. Run the full verify command and paste its exit code in the handoff.

## VERIFICATION GATES

- `pnpm -C packages/web exec playwright test e2e/sprint-05/verify-circulating.e2e.spec.ts`

## AGENT ASSIGNMENT

planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
Rationale: the feature lives in this suite's package, so its planner owns the contract and its reviewer validates the proof.

## DEPENDENCIES

- **Depends on:** CIR-002 (check), CIR-004 (archive mode), CIR-006 (figures), CIR-007 (withdrawn), CIR-008 (cache)
- **Blocks:** see SPRINT.md dependency waves

## NOTES

8 points: the composed journey across five prior tasks.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "CIR-009",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "guardrails": {
    "write_allowed": [
      "packages/web/e2e/sprint-05/verify-circulating.e2e.spec.ts"
    ],
    "write_prohibited": [
      "packages/archive/**",
      "packages/platform/**"
    ]
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "text": "The full link set verifies with matched=67 and mismatched=0",
      "verify": "pnpm -C packages/web exec playwright test e2e/sprint-05/verify-circulating.e2e.spec.ts",
      "scenario": {
        "must_observe": "the summary counts are asserted",
        "must_not_observe": "one altered token makes the suite fail",
        "negative_control": "one altered token makes the suite fail"
      }
    }
  ]
}
-->
