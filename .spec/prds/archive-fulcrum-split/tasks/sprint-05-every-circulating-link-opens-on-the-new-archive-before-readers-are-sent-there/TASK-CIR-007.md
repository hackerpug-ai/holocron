# CIR-007 — Withdrawn-page parity: a withdrawn token and a never-minted token answer the same page

> Sprint: [`sprint-05-every-circulating-link-opens-on-the-new-archive-before-readers-are-sent-there`](./SPRINT.md) · Sequence: 5 · Wave: C
> AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: nextjs-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

Proposed By: nextjs-planner

## BACKGROUND

**Problem.** The archive-mode reader has no withdrawn page and no defined behaviour for a never-minted token.

**Why it matters.** A document the operator took back must not become readable again, and a never-minted token must not reveal whether a document exists.

**Current.** Only the tunnel path serves the withdrawn page.

**Desired.** Archive mode serves the same withdrawn page, byte for byte, for a withdrawn token and a never-minted token.

## CRITICAL CONSTRAINTS (Never tier)

- MUST return 404 with the withdrawn page for a withdrawn token.
- MUST return the byte-identical page, same status and same headers, for a never-minted token.
- MUST NOT add a separate not-found page.
- NEVER reveal whether a withdrawn document exists.

## SPECIFICATION

**Objective.** Withdrawal survives the move.

**Success state.** A withdrawn token and a never-minted token produce byte-identical responses.

## ACCEPTANCE CRITERIA

### AC-1 — Withdrawn and never-minted tokens are indistinguishable [PRIMARY]

**GIVEN** a withdrawn token and a never-minted token

**WHEN** both are requested in archive mode

**THEN** both answer 404 with the same body bytes, status and cache headers

**Verify:** `pnpm -C packages/web exec playwright test e2e/sprint-05/withdrawn.spec.ts`

**Scenario summary:** must observe: body bytes are equal; must not observe / negative control: a never-minted token does not answer 200.

## TEST CRITERIA

| ID | Statement | AC |
|---|---|---|
| TC-1 | Body bytes are identical. | AC-1 |
| TC-2 | Status and cache headers are identical. | AC-1 |

## READING LIST

- `packages/web/lib/public-reader/origin.ts`
- `packages/archive/migrations/0001_door_v1.sql`

## GUARDRAILS

**WRITE-ALLOWED:**
- `packages/web/lib/public-reader/withdrawn.ts`
- `packages/web/e2e/sprint-05/withdrawn.spec.ts`

**WRITE-PROHIBITED:**
- `packages/archive/**`

## CODE PATTERN

One render function for both cases, keyed on the resolved share state rather than on the query.

## AGENT INSTRUCTIONS

1. Write the failing test named in the first AC's **Verify** line; run it and confirm it fails for the stated reason.
2. Implement the smallest change that makes the primary AC pass.
3. Make each remaining AC's test pass, one at a time.
4. Run the full verify command and paste its exit code in the handoff.

## VERIFICATION GATES

- `pnpm -C packages/web exec playwright test e2e/sprint-05/withdrawn.spec.ts`

## AGENT ASSIGNMENT

planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
Rationale: the feature lives in this suite's package, so its planner owns the contract and its reviewer validates the proof.

## DEPENDENCIES

- **Depends on:** CIR-004 (archive mode), CIR-005 (origin header)
- **Blocks:** see SPRINT.md dependency waves

## NOTES

The settled never-minted ruling needs no reader rewrite; this task implements it in archive mode.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "CIR-007",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "guardrails": {
    "write_allowed": [
      "packages/web/lib/public-reader/withdrawn.ts",
      "packages/web/e2e/sprint-05/withdrawn.spec.ts"
    ],
    "write_prohibited": [
      "packages/archive/**"
    ]
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "text": "Withdrawn and never-minted tokens are indistinguishable",
      "verify": "pnpm -C packages/web exec playwright test e2e/sprint-05/withdrawn.spec.ts",
      "scenario": {
        "must_observe": "body bytes are equal",
        "must_not_observe": "a never-minted token does not answer 200",
        "negative_control": "a never-minted token does not answer 200"
      }
    }
  ]
}
-->
