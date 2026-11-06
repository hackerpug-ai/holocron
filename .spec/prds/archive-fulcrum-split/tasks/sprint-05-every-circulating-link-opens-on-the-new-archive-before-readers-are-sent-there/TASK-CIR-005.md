# CIR-005 — Origin attribution header naming the archive on every archive-mode response

> Sprint: [`sprint-05-every-circulating-link-opens-on-the-new-archive-before-readers-are-sent-there`](./SPRINT.md) · Sequence: 5 · Wave: C
> AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> POINTS: 2 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: nextjs-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

Proposed By: nextjs-planner

## BACKGROUND

**Problem.** No response says which origin served it, so the operator cannot tell the archive from the tunnel.

**Why it matters.** The baseline comparison refuses `BASELINE_SAME_SERVER` because both sides stamp only `x-holocron-cache`; a distinct origin header is what makes the comparison meaningful.

**Current.** Only `x-holocron-cache` is stamped.

**Desired.** Every archive-mode response carries `x-holocron-origin: archive`; the tunnel path keeps its existing headers.

## CRITICAL CONSTRAINTS (Never tier)

- MUST stamp `x-holocron-origin: archive` on every archive-mode response, including the withdrawn page.
- MUST NOT stamp it on the tunnel path.
- NEVER include a secret or internal hostname in the header.

## SPECIFICATION

**Objective.** A response says which origin served it.

**Success state.** Archive-mode responses carry the archive header; tunnel responses do not.

## ACCEPTANCE CRITERIA

### AC-1 — Archive-mode responses are attributable to the archive [PRIMARY]

**GIVEN** an archive-mode worker

**WHEN** any `/d/<token>` response is returned

**THEN** it carries `x-holocron-origin: archive`

**Verify:** `pnpm -C packages/web exec playwright test e2e/sprint-05/origin-header.spec.ts`

**Scenario summary:** must observe: the header is present on a live page and on the withdrawn page; must not observe / negative control: the tunnel path does not carry it.

## TEST CRITERIA

| ID | Statement | AC |
|---|---|---|
| TC-1 | Live archive page carries the header. | AC-1 |
| TC-2 | Withdrawn archive page carries the header. | AC-1 |
| TC-3 | Tunnel response does not carry it. | AC-1 |

## READING LIST

- `packages/web/lib/public-reader/origin.ts`

## GUARDRAILS

**WRITE-ALLOWED:**
- `packages/web/lib/public-reader/render.ts`
- `packages/web/e2e/sprint-05/origin-header.spec.ts`

**WRITE-PROHIBITED:**
- `packages/archive/**`

## CODE PATTERN

Set the header where the response is assembled, beside the existing cache header.

## AGENT INSTRUCTIONS

1. Write the failing test named in the first AC's **Verify** line; run it and confirm it fails for the stated reason.
2. Implement the smallest change that makes the primary AC pass.
3. Make each remaining AC's test pass, one at a time.
4. Run the full verify command and paste its exit code in the handoff.

## VERIFICATION GATES

- `pnpm -C packages/web exec playwright test e2e/sprint-05/origin-header.spec.ts`

## AGENT ASSIGNMENT

planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
Rationale: the feature lives in this suite's package, so its planner owns the contract and its reviewer validates the proof.

## DEPENDENCIES

- **Depends on:** CIR-004 (archive mode)
- **Blocks:** see SPRINT.md dependency waves

## NOTES

Small feature with a real oracle.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "CIR-005",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "guardrails": {
    "write_allowed": [
      "packages/web/lib/public-reader/render.ts",
      "packages/web/e2e/sprint-05/origin-header.spec.ts"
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
      "text": "Archive-mode responses are attributable to the archive",
      "verify": "pnpm -C packages/web exec playwright test e2e/sprint-05/origin-header.spec.ts",
      "scenario": {
        "must_observe": "the header is present on a live page and on the withdrawn page",
        "must_not_observe": "the tunnel path does not carry it",
        "negative_control": "the tunnel path does not carry it"
      }
    }
  ]
}
-->
