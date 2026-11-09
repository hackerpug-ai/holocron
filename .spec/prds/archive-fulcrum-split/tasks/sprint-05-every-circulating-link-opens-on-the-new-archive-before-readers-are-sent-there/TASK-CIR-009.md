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

**Verify:** `pnpm -C packages/web exec playwright test e2e/sprint-05/verify-circulating.e2e.spec.ts --grep "AC-1"`

**Scenario summary:** must observe: the summary counts are asserted; must not observe / negative control: one altered token makes the suite fail.

## TEST CRITERIA

| ID | Statement | AC | Verify |
|---|---|---|---|
| TC-1 | Summary asserts matched=67. | AC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/verify-circulating.e2e.spec.ts --grep "TC-1"` |
| TC-2 | One altered token fails the suite. | AC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/verify-circulating.e2e.spec.ts --grep "TC-2"` |
| TC-3 | Never-minted token answers the withdrawn page. | AC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/verify-circulating.e2e.spec.ts --grep "TC-3"` |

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

- Focused, one per case (each supplies the pass for its own AC/TC):
  - `pnpm -C packages/web exec playwright test e2e/sprint-05/verify-circulating.e2e.spec.ts --grep "AC-1"`
  - `pnpm -C packages/web exec playwright test e2e/sprint-05/verify-circulating.e2e.spec.ts --grep "TC-1"`
  - `pnpm -C packages/web exec playwright test e2e/sprint-05/verify-circulating.e2e.spec.ts --grep "TC-2"`
  - `pnpm -C packages/web exec playwright test e2e/sprint-05/verify-circulating.e2e.spec.ts --grep "TC-3"`
- Affected regression: **BLOCKED**. Playwright exposes no consumer selector — its CLI offers `--grep` and `--last-failed` and nothing that maps a changed source file to the specs that exercise it. This task's whole write set is the spec file, so no product-source consumer set exists to select, and no root vitest project collects `packages/web/app/**`, `packages/web/lib/**` or e2e specs (measured 2026-11-09), so vitest cannot select the consumers of the reader path this suite composes either. Zero tests executed is not evidence. Fallback, the enclosing suite: `pnpm e2e:web`, which cold-boots the real origin and a real Worker build with run-scoped bindings.
- Schedule: this task has no `integration_obligations`, so `available_after` / `required_by` / `recheck_on` / `recheck_paths` are absent; the field set is empty and the fallback above stands in for it.
- Freshness: a Playwright run is fresh per execution: it drives a real reader and the recorded baseline, whose tokens, figure bytes and withdrawn state expire without a source change, so an older green is never cited. Human-gate steps 9, 10 and 14 are fresh per execution, never reused. A gate receipt is exact-candidate.

## TEST EXECUTION (change-aware)

Lane: Playwright in `packages/web` (`playwright.config.ts`); the spec path is relative to that package. Playwright has no dependency-based selection, so every pass here is a named case run against a real reader.

Each case's title carries its AC or TC token verbatim, so `--grep` selects exactly that case. The one AC and all three TCs share one spec file, so each command runs one case rather than the whole file. TC-2 is the rule's own negative control: it asserts the altered-token run fails, so a green result from it proves the failure path fires, not that nothing ran.

| Case | Focused command |
|---|---|
| AC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/verify-circulating.e2e.spec.ts --grep "AC-1"` |
| TC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/verify-circulating.e2e.spec.ts --grep "TC-1"` |
| TC-2 | `pnpm -C packages/web exec playwright test e2e/sprint-05/verify-circulating.e2e.spec.ts --grep "TC-2"` |
| TC-3 | `pnpm -C packages/web exec playwright test e2e/sprint-05/verify-circulating.e2e.spec.ts --grep "TC-3"` |

A filter that matches zero cases is BLOCKED, never a pass: Playwright exits 1 with `Error: No tests found.` (measured 2026-11-09), so the run is visibly blocked rather than silently green.

**Affected regression — BLOCKED.** Playwright has no consumer selector at all: `--grep` filters by test title and `--last-failed` by the previous run, and neither maps a changed source file to the specs that exercise it. This task writes only `packages/web/e2e/sprint-05/verify-circulating.e2e.spec.ts`, so it changes no product source and has no consumer set of its own; the regression it must catch is the reader path its five prerequisites touched, and no root vitest project collects `packages/web/app/**`, `packages/web/lib/**` or e2e specs (measured 2026-11-09), so vitest cannot select that either. Zero tests executed is not evidence. Fallback: `pnpm e2e:web`, which cold-boots the real origin and a real Worker build with run-scoped bindings. No saving is claimed for this task.

**Schedule.** No `integration_obligations` exist on this task, so `available_after` / `required_by` / `recheck_on` / `recheck_paths` were not invented; the field set is empty. The fallback above is the schedule: run it when this spec first lands and again after every later change to the spec or to any reader path it composes.

**Freshness.** A Playwright run is fresh per execution: it drives a real reader and the recorded baseline, whose tokens, figure bytes and withdrawn state expire without a source change, so an older green is never cited. Human-gate steps 9, 10 and 14 observe the live staging reader — step 14 is the owner's own first contact — and are fresh per execution, never reused. A gate receipt is exact-candidate.

**Reporting.** Report counts separately per class: executed, reused, unaffected, failed, blocked.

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
      "verify": "pnpm -C packages/web exec playwright test e2e/sprint-05/verify-circulating.e2e.spec.ts --grep \"AC-1\"",
      "scenario": {
        "must_observe": "the summary counts are asserted",
        "must_not_observe": "one altered token makes the suite fail",
        "negative_control": "one altered token makes the suite fail"
      }
    }
  ]
}
-->
