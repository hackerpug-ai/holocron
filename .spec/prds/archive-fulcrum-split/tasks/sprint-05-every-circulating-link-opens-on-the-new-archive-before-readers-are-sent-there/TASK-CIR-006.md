# CIR-006 — Figure bytes from R2 through the token-gated route

> Sprint: [`sprint-05-every-circulating-link-opens-on-the-new-archive-before-readers-are-sent-there`](./SPRINT.md) · Sequence: 5 · Wave: C
> AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: nextjs-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

Proposed By: nextjs-planner

## BACKGROUND

**Problem.** The reader serves no figure bytes from R2; figures are unreachable when the archive is the origin.

**Why it matters.** A link that opens without its figures is a broken link to the reader who was sent it.

**Current.** The assets route reads through the tunnel origin, not archive R2.

**Desired.** Archive mode serves each figure from R2 with the correct content type and length, gated by the same token that gates the page.

## CRITICAL CONSTRAINTS (Never tier)

- MUST serve figure bytes only for a token that can open the page.
- MUST set the content type and content length the stored object declares.
- MUST return the stored bytes unchanged, so a sha256 comparison against the baseline holds.
- NEVER serve a figure for a withdrawn or unknown token.

## SPECIFICATION

**Objective.** Figures load from R2 for every live link.

**Success state.** A figure fetched from the staging reader has the same sha256 as the baseline's figure.

## ACCEPTANCE CRITERIA

### AC-1 — A live link's figure is served from R2 byte-for-byte [PRIMARY]

**GIVEN** a live token with a figure in archive R2

**WHEN** the figure URL is fetched

**THEN** the bytes match the R2 object and their sha256 equals the baseline's

**Verify:** `pnpm -C packages/web exec playwright test e2e/sprint-05/figures.spec.ts --grep "AC-1"`

**Scenario summary:** must observe: sha256 equals the R2 object; must not observe / negative control: a withdrawn token's figure is refused.

## TEST CRITERIA

| ID | Statement | AC | Verify |
|---|---|---|---|
| TC-1 | Live figure sha256 matches R2. | AC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/figures.spec.ts --grep "TC-1"` |
| TC-2 | Withdrawn token's figure is refused. | AC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/figures.spec.ts --grep "TC-2"` |

## READING LIST

- `packages/web/app/(public)/d/[token]/assets/[id]/route.ts`
- `packages/web/lib/share-token.ts`

## GUARDRAILS

**WRITE-ALLOWED:**
- `packages/web/lib/public-reader/figures.ts`
- `packages/web/app/(public)/d/[token]/assets/[id]/route.ts`
- `packages/web/e2e/sprint-05/figures.spec.ts`

**WRITE-PROHIBITED:**
- `packages/archive/**`

## CODE PATTERN

Reuse the token gate in `lib/share-token.ts`; read the object from the ARCHIVE R2 binding.

## AGENT INSTRUCTIONS

1. Write the failing test named in the first AC's **Verify** line; run it and confirm it fails for the stated reason.
2. Implement the smallest change that makes the primary AC pass.
3. Make each remaining AC's test pass, one at a time.
4. Run the full verify command and paste its exit code in the handoff.

## VERIFICATION GATES

- Focused, one per case (each supplies the pass for its own AC/TC):
  - `pnpm -C packages/web exec playwright test e2e/sprint-05/figures.spec.ts --grep "AC-1"`
  - `pnpm -C packages/web exec playwright test e2e/sprint-05/figures.spec.ts --grep "TC-1"`
  - `pnpm -C packages/web exec playwright test e2e/sprint-05/figures.spec.ts --grep "TC-2"`
- Affected regression: **BLOCKED**. Playwright exposes no consumer selector — its CLI offers `--grep` and `--last-failed` and nothing that maps a changed source file to the specs that exercise it. Vitest cannot stand in either: no root project collects `packages/web/lib/**`, `packages/web/app/**` or `packages/archive/tests/**`, and `npx vitest related --run --project unit 'packages/web/app/(public)/d/[token]/assets/[id]/route.ts'` returns `No test files found, exiting with code 0` (measured 2026-11-09). Zero tests executed is not evidence. Fallback, the enclosing suite: `pnpm e2e:web`.
- Schedule: this task has no `integration_obligations`, so `available_after` / `required_by` / `recheck_on` / `recheck_paths` are absent; the field set is empty and the fallback above stands in for it.
- Freshness: a Playwright run is fresh per execution: figure bytes come from the run's own storage binding, which can change without a source diff, so an older green is never cited. A gate receipt is exact-candidate.

## TEST EXECUTION (change-aware)

Lane: Playwright in `packages/web` (`playwright.config.ts`); the spec path is relative to that package. Playwright has no dependency-based selection, so every pass here is a named case run against a real build.

Each case's title carries its AC or TC token verbatim, so `--grep` selects exactly that case. A sha256 comparison is only meaningful against the stored object, so this case requires the figure fixture to be present in the run.

| Case | Focused command |
|---|---|
| AC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/figures.spec.ts --grep "AC-1"` |
| TC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/figures.spec.ts --grep "TC-1"` |
| TC-2 | `pnpm -C packages/web exec playwright test e2e/sprint-05/figures.spec.ts --grep "TC-2"` |

A filter that matches zero cases is BLOCKED, never a pass: Playwright exits 1 with `Error: No tests found.` (measured 2026-11-09), so the run is visibly blocked rather than silently green.

**Affected regression — BLOCKED.** Playwright has no consumer selector at all: `--grep` filters by test title and `--last-failed` by the previous run, and neither maps a changed source file to the specs that exercise it. Vitest cannot cover the gap: no root project collects `packages/web/lib/**`, `packages/web/app/**` or `packages/archive/tests/**`, so `npx vitest related --run --project unit 'packages/web/app/(public)/d/[token]/assets/[id]/route.ts'` returns `No test files found, exiting with code 0` (measured 2026-11-09). Zero tests executed is not evidence. Fallback: `pnpm e2e:web`, which cold-boots the real origin and a real Worker build with run-scoped bindings. No saving is claimed for this task.

**Schedule.** No `integration_obligations` exist on this task, so `available_after` / `required_by` / `recheck_on` / `recheck_paths` were not invented; the field set is empty. The fallback above is the schedule: run it when the figure route first changes and again after every later change to `figures.ts` or the assets route.

**Freshness.** A Playwright run is fresh per execution: figure bytes come from the run's own storage binding, which can change without a source diff, so an older green is never cited. A gate receipt is exact-candidate.

**Reporting.** Report counts separately per class: executed, reused, unaffected, failed, blocked.

## AGENT ASSIGNMENT

planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
Rationale: the feature lives in this suite's package, so its planner owns the contract and its reviewer validates the proof.

## DEPENDENCIES

- **Depends on:** CIR-004 (archive mode)
- **Blocks:** see SPRINT.md dependency waves

## NOTES

The figure half of the gate depends on the owner sharing one figure-bearing document.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "CIR-006",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "guardrails": {
    "write_allowed": [
      "packages/web/lib/public-reader/figures.ts",
      "packages/web/app/(public)/d/[token]/assets/[id]/route.ts",
      "packages/web/e2e/sprint-05/figures.spec.ts"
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
      "text": "A live link's figure is served from R2 byte-for-byte",
      "verify": "pnpm -C packages/web exec playwright test e2e/sprint-05/figures.spec.ts --grep \"AC-1\"",
      "scenario": {
        "must_observe": "sha256 equals the R2 object",
        "must_not_observe": "a withdrawn token's figure is refused",
        "negative_control": "a withdrawn token's figure is refused"
      }
    }
  ]
}
-->
