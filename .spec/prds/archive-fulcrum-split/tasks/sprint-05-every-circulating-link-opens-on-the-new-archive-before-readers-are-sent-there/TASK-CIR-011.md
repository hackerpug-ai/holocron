# CIR-011 — Oversize-body detection: an unloadable document reads oversize, never missing

> Sprint: [`sprint-05-every-circulating-link-opens-on-the-new-archive-before-readers-are-sent-there`](./SPRINT.md) · Sequence: 5 · Wave: B
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 2 · TYPE: INFRA · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: skipped · RED_GREEN_REQUIRED: no

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** A document body above the D1 row limit silently disappears and reads as a missing link.

**Why it matters.** An oversize body must be named as oversize before the snapshot load is trusted; otherwise the gate reports a missing link that is really a size limit.

**Current.** No size probe exists in the link check.

**Desired.** The check reports `oversize` with the body size for a document above the limit, counted separately from `missing`.

## CRITICAL CONSTRAINTS (Never tier)

- MUST detect a body above the D1 row limit before the load is trusted.
- MUST report `oversize` separately from `missing` and `mismatched`.
- NEVER drop an oversize document silently.

## SPECIFICATION

**Objective.** Size limits are visible, not silent.

**Success state.** An oversize body reads `oversize` with its size; the summary counts it separately.

## ACCEPTANCE CRITERIA

### AC-1 — An oversize body is named as oversize [PRIMARY]

**GIVEN** a document body above the D1 row limit

**WHEN** the check runs

**THEN** the token reads `oversize` with its byte size and is counted separately

**Verify:** `PLATFORM_IT=1 npx vitest run --project integration packages/platform/tests/integration/sprint-05/oversize.test.ts -t "AC-1"`

**Scenario summary:** must observe: oversize is separate from missing; must not observe / negative control: a missing row still reads missing.

## TEST CRITERIA

| ID | Statement | AC | Verify |
|---|---|---|---|
| TC-1 | Oversize reads oversize with size. | AC-1 | `PLATFORM_IT=1 npx vitest run --project integration packages/platform/tests/integration/sprint-05/oversize.test.ts -t "TC-1"` |
| TC-2 | Missing row still reads missing. | AC-1 | `PLATFORM_IT=1 npx vitest run --project integration packages/platform/tests/integration/sprint-05/oversize.test.ts -t "TC-2"` |

## READING LIST

- `packages/platform/src/cli/holo.ts`
- `packages/archive/migrations/0001_door_v1.sql`

## GUARDRAILS

**WRITE-ALLOWED:**
- `packages/platform/src/cli/holo.ts`
- `packages/platform/tests/integration/sprint-05/oversize.test.ts`

**WRITE-PROHIBITED:**
- `packages/web/**`

## CODE PATTERN

Add the probe beside the existing count logic in the verified-read path.

## AGENT INSTRUCTIONS

1. Write the failing test named in the first AC's **Verify** line; run it and confirm it fails for the stated reason.
2. Implement the smallest change that makes the primary AC pass.
3. Make each remaining AC's test pass, one at a time.
4. Run the full verify command and paste its exit code in the handoff.

## VERIFICATION GATES

- Focused, one per case (each supplies the pass for its own AC/TC):
  - `PLATFORM_IT=1 npx vitest run --project integration packages/platform/tests/integration/sprint-05/oversize.test.ts -t "AC-1"`
  - `PLATFORM_IT=1 npx vitest run --project integration packages/platform/tests/integration/sprint-05/oversize.test.ts -t "TC-1"`
  - `PLATFORM_IT=1 npx vitest run --project integration packages/platform/tests/integration/sprint-05/oversize.test.ts -t "TC-2"`
- Affected regression: **BLOCKED**. `npx vitest related --run --project integration packages/platform/src/cli/holo.ts` exits 0 with `No test files found` (measured 2026-11-09), so selection is empty and proves nothing: the harness spawns the CLI by path, so no module-graph edge points from `oversize.test.ts` to it. Fallback, the enclosing suite: `PLATFORM_IT=1 npx vitest run --project integration packages/platform/tests/integration/`.
- Schedule: this task has no `integration_obligations`, so `available_after` / `required_by` / `recheck_on` / `recheck_paths` are absent; the field set is empty and the fallback above stands in for it.
- Freshness: every `PLATFORM_IT=1` execution is fresh, and a gate receipt is exact-candidate.

## TEST EXECUTION (change-aware)

Lane: `integration` (`vitest/4.1.0`), gated by `PLATFORM_IT=1`. The behavior under test is CLI-backed — the harness spawns `packages/platform/src/cli/holo.ts` as a path string, so the module graph never connects this test file to the CLI.

Each case's title carries its AC or TC token verbatim, so the named-case filter selects exactly that case. One file holds the AC and both TCs, so each command runs one case rather than the whole file.

| Case | Focused command |
|---|---|
| AC-1 | `PLATFORM_IT=1 npx vitest run --project integration packages/platform/tests/integration/sprint-05/oversize.test.ts -t "AC-1"` |
| TC-1 | `PLATFORM_IT=1 npx vitest run --project integration packages/platform/tests/integration/sprint-05/oversize.test.ts -t "TC-1"` |
| TC-2 | `PLATFORM_IT=1 npx vitest run --project integration packages/platform/tests/integration/sprint-05/oversize.test.ts -t "TC-2"` |

A filter that matches zero cases is BLOCKED, never a pass: vitest exits 0 and reports the file skipped (measured 2026-11-09), so a skipped count is not a pass.

**Affected regression — BLOCKED.** `npx vitest related --run --project integration packages/platform/src/cli/holo.ts` returns `No test files found, exiting with code 0` (measured 2026-11-09). Selection is empty because the CLI is spawned by path, not imported, so no edge in the module graph points here. Zero tests executed is not evidence. Fallback: `PLATFORM_IT=1 npx vitest run --project integration packages/platform/tests/integration/`. No saving is claimed for this task.

**Schedule.** No `integration_obligations` exist on this task, so `available_after` / `required_by` / `recheck_on` / `recheck_paths` were not invented; the field set is empty. The fallback above is the schedule: run it when the size probe in `holo.ts` first changes and again after every later change to that file.

**Freshness.** `PLATFORM_IT=1` is fresh per execution — the oversize body is written to a real D1 row limit for the run, and that state expires without a source change, so an older green is never cited. Human-gate step 12 observes the rehearsal archive and is fresh per execution, never reused. A gate receipt is exact-candidate.

**Reporting.** Report counts separately per class: executed, reused, unaffected, failed, blocked.

## AGENT ASSIGNMENT

planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
Rationale: the infra lives in this suite's package, so its planner owns the contract and its reviewer validates the proof.

## DEPENDENCIES

- **Depends on:** CIR-001 (link list)
- **Blocks:** see SPRINT.md dependency waves

## NOTES

Dark task: no gate step exercises it directly; step 12 exercises it. Required by CIR-002's oversize reporting.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "CIR-011",
  "tdd_mode": "skipped",
  "verification_policy": {
    "requires_tests": false,
    "requires_red_evidence": false,
    "requires_seeded_evidence": false
  },
  "guardrails": {
    "write_allowed": [
      "packages/platform/src/cli/holo.ts",
      "packages/platform/tests/integration/sprint-05/oversize.test.ts"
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
      "text": "An oversize body is named as oversize",
      "verify": "PLATFORM_IT=1 npx vitest run --project integration packages/platform/tests/integration/sprint-05/oversize.test.ts -t \"AC-1\"",
      "scenario": {
        "must_observe": "oversize is separate from missing",
        "must_not_observe": "a missing row still reads missing",
        "negative_control": "a missing row still reads missing"
      }
    }
  ]
}
-->
