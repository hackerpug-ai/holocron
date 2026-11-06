# CIR-010 — The phone sample: the same page and figures to a phone as to a desktop

> Sprint: [`sprint-05-every-circulating-link-opens-on-the-new-archive-before-readers-are-sent-there`](./SPRINT.md) · Sequence: 5 · Wave: E
> AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: nextjs-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

Proposed By: nextjs-planner

## BACKGROUND

**Problem.** No check proves that a phone browser gets the same page and figures without sign-in.

**Why it matters.** Most recipients open links on a phone; a link that only works on desktop fails the people it was sent to.

**Current.** No mobile-specific assertion exists.

**Desired.** A suite drives the reader with a phone user agent and asserts the same document, figures and no sign-in prompt.

## CRITICAL CONSTRAINTS (Never tier)

- MUST send a real phone user agent and viewport.
- MUST assert the same document bytes and figure bytes as the desktop request.
- MUST assert no sign-in redirect or prompt.
- NEVER weaken the assertion to a status code alone.

## SPECIFICATION

**Objective.** A phone sees what a desktop sees.

**Success state.** Phone and desktop responses carry the same document and figure bytes, with no sign-in.

## ACCEPTANCE CRITERIA

### AC-1 — A phone gets the same page and figures [PRIMARY]

**GIVEN** a live figure-bearing token

**WHEN** it is requested with a phone user agent

**THEN** the document and figure bytes equal the desktop response and no sign-in is required

**Verify:** `pnpm -C packages/web exec playwright test e2e/sprint-05/phone-sample.spec.ts`

**Scenario summary:** must observe: bytes equal the desktop response; must not observe / negative control: a sign-in redirect fails the test.

## TEST CRITERIA

| ID | Statement | AC |
|---|---|---|
| TC-1 | Document bytes equal desktop. | AC-1 |
| TC-2 | Figure bytes equal desktop. | AC-1 |
| TC-3 | No sign-in redirect. | AC-1 |

## READING LIST

- `packages/web/app/(public)/d/[token]/page.tsx`
- `packages/web/lib/public-reader/render.ts`

## GUARDRAILS

**WRITE-ALLOWED:**
- `packages/web/e2e/sprint-05/phone-sample.spec.ts`

**WRITE-PROHIBITED:**
- `packages/archive/**`

## CODE PATTERN

Playwright device emulation, matching the existing e2e suite's fixtures.

## AGENT INSTRUCTIONS

1. Write the failing test named in the first AC's **Verify** line; run it and confirm it fails for the stated reason.
2. Implement the smallest change that makes the primary AC pass.
3. Make each remaining AC's test pass, one at a time.
4. Run the full verify command and paste its exit code in the handoff.

## VERIFICATION GATES

- `pnpm -C packages/web exec playwright test e2e/sprint-05/phone-sample.spec.ts`

## AGENT ASSIGNMENT

planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
Rationale: the feature lives in this suite's package, so its planner owns the contract and its reviewer validates the proof.

## DEPENDENCIES

- **Depends on:** CIR-006 (figures), CIR-009 (verification suite)
- **Blocks:** see SPRINT.md dependency waves

## NOTES

The human phone sample is step 13; this automates the same observation.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "CIR-010",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "guardrails": {
    "write_allowed": [
      "packages/web/e2e/sprint-05/phone-sample.spec.ts"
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
      "text": "A phone gets the same page and figures",
      "verify": "pnpm -C packages/web exec playwright test e2e/sprint-05/phone-sample.spec.ts",
      "scenario": {
        "must_observe": "bytes equal the desktop response",
        "must_not_observe": "a sign-in redirect fails the test",
        "negative_control": "a sign-in redirect fails the test"
      }
    }
  ]
}
-->
