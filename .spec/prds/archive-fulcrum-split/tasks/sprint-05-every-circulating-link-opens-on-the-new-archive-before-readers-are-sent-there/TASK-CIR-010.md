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

**Verify:** `pnpm -C packages/web exec playwright test e2e/sprint-05/phone-sample.spec.ts --grep "AC-1"`

**Scenario summary:** must observe: bytes equal the desktop response; must not observe / negative control: a sign-in redirect fails the test.

## TEST CRITERIA

| ID | Statement | AC | Verify |
|---|---|---|---|
| TC-1 | Document bytes equal desktop. | AC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/phone-sample.spec.ts --grep "TC-1"` |
| TC-2 | Figure bytes equal desktop. | AC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/phone-sample.spec.ts --grep "TC-2"` |
| TC-3 | No sign-in redirect. | AC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/phone-sample.spec.ts --grep "TC-3"` |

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

- Focused, one per case (each supplies the pass for its own AC/TC):
  - `pnpm -C packages/web exec playwright test e2e/sprint-05/phone-sample.spec.ts --grep "AC-1"`
  - `pnpm -C packages/web exec playwright test e2e/sprint-05/phone-sample.spec.ts --grep "TC-1"`
  - `pnpm -C packages/web exec playwright test e2e/sprint-05/phone-sample.spec.ts --grep "TC-2"`
  - `pnpm -C packages/web exec playwright test e2e/sprint-05/phone-sample.spec.ts --grep "TC-3"`
- Affected regression: **BLOCKED**. Playwright exposes no consumer selector — its CLI offers `--grep` and `--last-failed` and nothing that maps a changed source file to the specs that exercise it. This task's whole write set is the spec file, so it changes no product source and has no consumer set of its own; the reader path it observes is owned by CIR-004 and CIR-006, and no root vitest project collects `packages/web/app/**`, `packages/web/lib/**` or e2e specs (measured 2026-11-09), so vitest cannot select that either. Zero tests executed is not evidence. Fallback, the enclosing suite: `pnpm e2e:web`, which cold-boots the real origin and a real Worker build with run-scoped bindings.
- Schedule: this task has no `integration_obligations`, so `available_after` / `required_by` / `recheck_on` / `recheck_paths` are absent; the field set is empty and the fallback above stands in for it.
- Freshness: a Playwright run is fresh per execution: it drives a real reader with run-scoped bindings and a seeded real origin, whose document and figure bytes expire without a source change, so an older green is never cited. Human-gate step 13 is fresh per execution, never reused. A gate receipt is exact-candidate.

## TEST EXECUTION (change-aware)

Lane: Playwright in `packages/web` (`playwright.config.ts`); the spec path is relative to that package. Playwright has no dependency-based selection, so every pass here is a named case run against a real reader.

Each case's title carries its AC or TC token verbatim, so `--grep` selects exactly that case. The one AC and all three TCs share one spec file, so each command runs one case rather than the whole file. A byte comparison against the desktop request is only meaningful inside one run, so the case needs the real device emulation and the real origin, not a stub response.

| Case | Focused command |
|---|---|
| AC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/phone-sample.spec.ts --grep "AC-1"` |
| TC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/phone-sample.spec.ts --grep "TC-1"` |
| TC-2 | `pnpm -C packages/web exec playwright test e2e/sprint-05/phone-sample.spec.ts --grep "TC-2"` |
| TC-3 | `pnpm -C packages/web exec playwright test e2e/sprint-05/phone-sample.spec.ts --grep "TC-3"` |

A filter that matches zero cases is BLOCKED, never a pass: Playwright exits 1 with `Error: No tests found.` (measured 2026-11-09), so the run is visibly blocked rather than silently green.

**Affected regression — BLOCKED.** Playwright has no consumer selector at all: `--grep` filters by test title and `--last-failed` by the previous run, and neither maps a changed source file to the specs that exercise it. This task writes only `packages/web/e2e/sprint-05/phone-sample.spec.ts`, so it changes no product source and has no consumer set of its own; what it must watch for is drift in the reader it observes, and no root vitest project collects `packages/web/app/**`, `packages/web/lib/**` or e2e specs (measured 2026-11-09), so vitest cannot select that either. Zero tests executed is not evidence. Fallback: `pnpm e2e:web`, which cold-boots the real origin and a real Worker build with run-scoped bindings. No saving is claimed for this task.

**Schedule.** No `integration_obligations` exist on this task, so `available_after` / `required_by` / `recheck_on` / `recheck_paths` were not invented; the field set is empty. The fallback above is the schedule: run it when this spec first lands and again after every later change to the spec or to the reader path in `packages/web/lib/public-reader/render.ts`.

**Freshness.** A Playwright run is fresh per execution: it drives a real reader with run-scoped bindings and a seeded real origin, so a retained green cannot describe a later build and is never cited. Human-gate step 13 — five links opened on the owner's own phone in a private window — is fresh per execution, never reused. A gate receipt is exact-candidate.

**Reporting.** Report counts separately per class: executed, reused, unaffected, failed, blocked.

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
      "verify": "pnpm -C packages/web exec playwright test e2e/sprint-05/phone-sample.spec.ts --grep \"AC-1\"",
      "scenario": {
        "must_observe": "bytes equal the desktop response",
        "must_not_observe": "a sign-in redirect fails the test",
        "negative_control": "a sign-in redirect fails the test"
      }
    }
  ]
}
-->
