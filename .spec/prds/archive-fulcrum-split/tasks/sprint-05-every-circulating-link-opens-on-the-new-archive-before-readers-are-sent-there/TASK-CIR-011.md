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

**Verify:** `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-05/oversize.test.ts`

**Scenario summary:** must observe: oversize is separate from missing; must not observe / negative control: a missing row still reads missing.

## TEST CRITERIA

| ID | Statement | AC |
|---|---|---|
| TC-1 | Oversize reads oversize with size. | AC-1 |
| TC-2 | Missing row still reads missing. | AC-1 |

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

- `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-05/oversize.test.ts`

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
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-05/oversize.test.ts",
      "scenario": {
        "must_observe": "oversize is separate from missing",
        "must_not_observe": "a missing row still reads missing",
        "negative_control": "a missing row still reads missing"
      }
    }
  ]
}
-->
