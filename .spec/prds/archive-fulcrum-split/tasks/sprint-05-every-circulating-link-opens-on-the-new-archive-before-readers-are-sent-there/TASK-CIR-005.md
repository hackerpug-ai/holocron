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

**Verify:** `pnpm -C packages/web exec playwright test e2e/sprint-05/origin-header.spec.ts --grep "AC-1"`

**Scenario summary:** must observe: the header is present on a live page and on the withdrawn page; must not observe / negative control: the tunnel path does not carry it.

## TEST CRITERIA

| ID | Statement | AC | Verify |
|---|---|---|---|
| TC-1 | Live archive page carries the header. | AC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/origin-header.spec.ts --grep "TC-1"` |
| TC-2 | Withdrawn archive page carries the header. | AC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/origin-header.spec.ts --grep "TC-2"` |
| TC-3 | Tunnel response does not carry it. | AC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/origin-header.spec.ts --grep "TC-3"` |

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

- Focused, one per case (each supplies the pass for its own AC/TC):
  - `pnpm -C packages/web exec playwright test e2e/sprint-05/origin-header.spec.ts --grep "AC-1"`
  - `pnpm -C packages/web exec playwright test e2e/sprint-05/origin-header.spec.ts --grep "TC-1"`
  - `pnpm -C packages/web exec playwright test e2e/sprint-05/origin-header.spec.ts --grep "TC-2"`
  - `pnpm -C packages/web exec playwright test e2e/sprint-05/origin-header.spec.ts --grep "TC-3"`
- Affected regression: **BLOCKED**. Playwright exposes no consumer selector — its CLI offers `--grep` and `--last-failed` and nothing that maps a changed source file to the specs that exercise it. Vitest cannot stand in either: no root project collects `packages/web/lib/**`, `packages/web/app/**` or `packages/archive/tests/**`, and `npx vitest related --run --project unit packages/web/lib/public-reader/render.ts` returns `No test files found, exiting with code 0` (measured 2026-11-09). Zero tests executed is not evidence. Fallback, the enclosing suite: `pnpm e2e:web`.
- Schedule: this task has no `integration_obligations`, so `available_after` / `required_by` / `recheck_on` / `recheck_paths` are absent; the field set is empty and the fallback above stands in for it.
- Freshness: a Playwright run is fresh per execution: it drives a real Worker build with run-scoped bindings and a seeded real origin, which expire without a source change, so an older green is never cited. A gate receipt is exact-candidate.

## TEST EXECUTION (change-aware)

Lane: Playwright in `packages/web` (`playwright.config.ts`); the spec path is relative to that package. Playwright has no dependency-based selection, so every pass here is a named case run against a real build.

Each case's title carries its AC or TC token verbatim, so `--grep` selects exactly that case. All three TCs live in one spec file, so each command runs one case rather than the whole file.

| Case | Focused command |
|---|---|
| AC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/origin-header.spec.ts --grep "AC-1"` |
| TC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/origin-header.spec.ts --grep "TC-1"` |
| TC-2 | `pnpm -C packages/web exec playwright test e2e/sprint-05/origin-header.spec.ts --grep "TC-2"` |
| TC-3 | `pnpm -C packages/web exec playwright test e2e/sprint-05/origin-header.spec.ts --grep "TC-3"` |

A filter that matches zero cases is BLOCKED, never a pass: Playwright exits 1 with `Error: No tests found.` (measured 2026-11-09), so the run is visibly blocked rather than silently green.

**Affected regression — BLOCKED.** Playwright has no consumer selector at all: `--grep` filters by test title and `--last-failed` by the previous run, and neither maps a changed source file to the specs that exercise it. Vitest cannot cover the gap: no root project collects `packages/web/lib/**`, `packages/web/app/**` or `packages/archive/tests/**`, so `npx vitest related --run --project unit packages/web/lib/public-reader/render.ts` returns `No test files found, exiting with code 0` (measured 2026-11-09). Zero tests executed is not evidence. Fallback: `pnpm e2e:web`, which cold-boots the real origin and a real Worker build with run-scoped bindings. No saving is claimed for this task.

**Schedule.** No `integration_obligations` exist on this task, so `available_after` / `required_by` / `recheck_on` / `recheck_paths` were not invented; the field set is empty. The fallback above is the schedule: run it when the response assembly in `packages/web/lib/public-reader/render.ts` first changes and again after every later change to that file.

**Freshness.** A Playwright run is fresh per execution: it drives a real Worker build with run-scoped bindings and a seeded real origin, which expire without a source change, so an older green is never cited. A gate receipt is exact-candidate.

**Reporting.** Report counts separately per class: executed, reused, unaffected, failed, blocked.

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
      "verify": "pnpm -C packages/web exec playwright test e2e/sprint-05/origin-header.spec.ts --grep \"AC-1\"",
      "scenario": {
        "must_observe": "the header is present on a live page and on the withdrawn page",
        "must_not_observe": "the tunnel path does not carry it",
        "negative_control": "the tunnel path does not carry it"
      }
    }
  ]
}
-->
