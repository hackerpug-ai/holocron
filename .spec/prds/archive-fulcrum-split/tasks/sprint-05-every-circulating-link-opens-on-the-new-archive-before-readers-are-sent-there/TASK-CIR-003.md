# CIR-003 — The staging reader hostname bound to the snapshot-loaded archive

> Sprint: [`sprint-05-every-circulating-link-opens-on-the-new-archive-before-readers-are-sent-there`](./SPRINT.md) · Sequence: 5 · Wave: A
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> POINTS: 5 · TYPE: INFRA · PRIORITY: P0
> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: skipped · RED_GREEN_REQUIRED: no

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

Proposed By: cloudflare-workers-planner

## BACKGROUND

**Problem.** No staging reader exists. The rehearsal hostname answers 404 and `wrangler.jsonc` binds only `SELF`.

**Why it matters.** The gate must be checked before readers are sent to the new archive, so it needs a reader that is bound to the archive but is not the production hostname.

**Current.** `packages/web/wrangler.jsonc` declares only `SELF` and sets `ORIGIN_BASE_URL` to the device tunnel origin.

**Desired.** A `holocron-web-rehearsal` Worker with an `ARCHIVE` service binding to the rehearsal archive, deployed by the repo's own `deploy:preview` path.

## CRITICAL CONSTRAINTS (Never tier)

- MUST add a rehearsal environment with an `ARCHIVE` service binding to the rehearsal archive Worker.
- MUST leave the production environment's `SELF` binding and `ORIGIN_BASE_URL` unchanged.
- MUST fail the deploy with a named error when the ARCHIVE binding is absent.
- NEVER point the staging hostname at production D1 or R2.

## SPECIFICATION

**Objective.** A staging reader hostname exists and is bound to the rehearsal archive.

**Success state.** The rehearsal hostname answers `/d/<token>` and its worker reports the ARCHIVE binding.

## ACCEPTANCE CRITERIA

### AC-1 — The rehearsal environment declares the ARCHIVE binding [PRIMARY]

**GIVEN** the rehearsal environment config

**WHEN** the worker is deployed

**THEN** the deployed worker reports an ARCHIVE service binding and the production environment is unchanged

**Verify:** `pnpm -C packages/web exec playwright test e2e/sprint-05/staging-binding.spec.ts --grep "AC-1"`

**Scenario summary:** must observe: the rehearsal env has ARCHIVE; must not observe / negative control: the production env still has only SELF.

## TEST CRITERIA

| ID | Statement | AC | Verify |
|---|---|---|---|
| TC-1 | The rehearsal env declares ARCHIVE. | AC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/staging-binding.spec.ts --grep "TC-1"` |
| TC-2 | The production env is unchanged. | AC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/staging-binding.spec.ts --grep "TC-2"` |

## READING LIST

- `packages/web/wrangler.jsonc`
- `packages/archive/wrangler.jsonc`

## GUARDRAILS

**WRITE-ALLOWED:**
- `packages/web/wrangler.jsonc`
- `packages/web/e2e/sprint-05/staging-binding.spec.ts`

**WRITE-PROHIBITED:**
- `packages/web/app/**`
- `packages/archive/wrangler.jsonc`

## CODE PATTERN

Follow the existing `env.preview` block in `packages/archive/wrangler.jsonc` for a second environment with its own bindings.

## AGENT INSTRUCTIONS

1. Write the failing test named in the first AC's **Verify** line; run it and confirm it fails for the stated reason.
2. Implement the smallest change that makes the primary AC pass.
3. Make each remaining AC's test pass, one at a time.
4. Run the full verify command and paste its exit code in the handoff.

## VERIFICATION GATES

- Focused, one per case (each supplies the pass for its own AC/TC):
  - `pnpm -C packages/web exec playwright test e2e/sprint-05/staging-binding.spec.ts --grep "AC-1"`
  - `pnpm -C packages/web exec playwright test e2e/sprint-05/staging-binding.spec.ts --grep "TC-1"`
  - `pnpm -C packages/web exec playwright test e2e/sprint-05/staging-binding.spec.ts --grep "TC-2"`
- Affected regression: **BLOCKED**. Playwright exposes no consumer selector — its CLI offers `--grep` and `--last-failed` and nothing that maps a changed source file to the specs that exercise it. Vitest cannot stand in either: no root project collects `packages/web/lib/**`, `packages/web/app/**` or `packages/archive/tests/**`, and `npx vitest related --run --project unit packages/web/wrangler.jsonc` returns `No test files found, exiting with code 0` (measured 2026-11-09). Zero tests executed is not evidence. Fallback, the enclosing suite: `pnpm e2e:web`.
- Schedule: this task has no `integration_obligations`, so `available_after` / `required_by` / `recheck_on` / `recheck_paths` are absent; the field set is empty and the fallback above stands in for it.
- Freshness: a Playwright run is fresh per execution: it reads a deployed environment's resolved bindings, which can change without a source diff, so an older green is never cited. A gate receipt is exact-candidate.

## TEST EXECUTION (change-aware)

Lane: Playwright in `packages/web` (`playwright.config.ts`); the spec path is relative to that package. Playwright has no dependency-based selection, so every pass here is a named case run against a real build.

Each case's title carries its AC or TC token verbatim, so `--grep` selects exactly that case. The oracle is a deployed environment's resolved bindings, so the run needs the real `wrangler`-built worker, not a stub.

| Case | Focused command |
|---|---|
| AC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/staging-binding.spec.ts --grep "AC-1"` |
| TC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/staging-binding.spec.ts --grep "TC-1"` |
| TC-2 | `pnpm -C packages/web exec playwright test e2e/sprint-05/staging-binding.spec.ts --grep "TC-2"` |

A filter that matches zero cases is BLOCKED, never a pass: Playwright exits 1 with `Error: No tests found.` (measured 2026-11-09), so the run is visibly blocked rather than silently green.

**Affected regression — BLOCKED.** Playwright has no consumer selector at all: `--grep` filters by test title and `--last-failed` by the previous run, and neither maps a changed source file to the specs that exercise it. Vitest cannot cover the gap: no root project collects `packages/web/lib/**`, `packages/web/app/**` or `packages/archive/tests/**`, so `npx vitest related --run --project unit packages/web/wrangler.jsonc` returns `No test files found, exiting with code 0` (measured 2026-11-09). Zero tests executed is not evidence. Fallback: `pnpm e2e:web`, which cold-boots the real origin and a real Worker build with run-scoped bindings. No saving is claimed for this task.

**Schedule.** No `integration_obligations` exist on this task, so `available_after` / `required_by` / `recheck_on` / `recheck_paths` were not invented; the field set is empty. The fallback above is the schedule: run it when the rehearsal environment in `packages/web/wrangler.jsonc` first changes and again after every later change to that file.

**Freshness.** A Playwright run is fresh per execution: it reads a deployed environment's resolved bindings, which can change without a source diff, so an older green is never cited. A gate receipt is exact-candidate.

**Reporting.** Report counts separately per class: executed, reused, unaffected, failed, blocked.

## AGENT ASSIGNMENT

planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
Rationale: the infra lives in this suite's package, so its planner owns the contract and its reviewer validates the proof.

## DEPENDENCIES

- **Depends on:** none
- **Blocks:** see SPRINT.md dependency waves

## NOTES

Config only; no product code.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "CIR-003",
  "tdd_mode": "skipped",
  "verification_policy": {
    "requires_tests": false,
    "requires_red_evidence": false,
    "requires_seeded_evidence": false
  },
  "guardrails": {
    "write_allowed": [
      "packages/web/wrangler.jsonc",
      "packages/web/e2e/sprint-05/staging-binding.spec.ts"
    ],
    "write_prohibited": [
      "packages/web/app/**",
      "packages/archive/wrangler.jsonc"
    ]
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "text": "The rehearsal environment declares the ARCHIVE binding",
      "verify": "pnpm -C packages/web exec playwright test e2e/sprint-05/staging-binding.spec.ts --grep \"AC-1\"",
      "scenario": {
        "must_observe": "the rehearsal env has ARCHIVE",
        "must_not_observe": "the production env still has only SELF",
        "negative_control": "the production env still has only SELF"
      }
    }
  ]
}
-->
