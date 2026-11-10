# CIR-008 — Edge-cache correctness: the withdrawn page and the failure shell are never cached as a document

> Sprint: [`sprint-05-every-circulating-link-opens-on-the-new-archive-before-readers-are-sent-there`](./SPRINT.md) · Sequence: 5 · Wave: D
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

Proposed By: cloudflare-workers-planner

## BACKGROUND

**Problem.** Cache behaviour for the withdrawn page and the failure shell is undefined in archive mode.

**Why it matters.** A cached withdrawn page served as a document, or a cached 502 served later as content, breaks the promise the gate checks.

**Current.** The production path stamps a cache header only; there is no archive-mode cache policy.

**Desired.** The withdrawn page is cacheable only as a withdrawn page; the 502 shell is `no-store` and never cached as a document; the cache key includes the token.

## CRITICAL CONSTRAINTS (Never tier)

- MUST key the cache by token.
- MUST mark the failure shell `no-store`.
- MUST NOT let a withdrawn response be served for a live token.
- NEVER cache a document body under the withdrawn key.

## SPECIFICATION

**Objective.** Cache behaviour cannot turn a withdrawal into a document.

**Success state.** A withdrawn response stays withdrawn across cache hits; the failure shell is never cached.

## ACCEPTANCE CRITERIA

### AC-1 — The cache cannot serve content for a withdrawn token [PRIMARY]

**GIVEN** a withdrawn token requested twice

**WHEN** the second request is a cache hit

**THEN** it still answers the withdrawn page and never a document body

**Verify:** `pnpm -C packages/web exec playwright test e2e/sprint-05/cache.spec.ts --grep "AC-1"`

**Scenario summary:** must observe: the second response is still withdrawn; must not observe / negative control: the failure shell carries no-store.

## TEST CRITERIA

| ID | Statement | AC | Verify |
|---|---|---|---|
| TC-1 | Second withdrawn request is still withdrawn. | AC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/cache.spec.ts --grep "TC-1"` |
| TC-2 | Failure shell carries no-store. | AC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/cache.spec.ts --grep "TC-2"` |

## READING LIST

- `packages/web/wrangler.jsonc`
- `packages/web/lib/public-reader/origin.ts`

## GUARDRAILS

**WRITE-ALLOWED:**
- `packages/web/lib/public-reader/cache.ts`
- `packages/web/wrangler.jsonc`
- `packages/web/e2e/sprint-05/cache.spec.ts`

**WRITE-PROHIBITED:**
- `packages/archive/**`

## CODE PATTERN

Follow the existing cache-header helper used by the tunnel path; add the token to the key.

## AGENT INSTRUCTIONS

1. Write the failing test named in the first AC's **Verify** line; run it and confirm it fails for the stated reason.
2. Implement the smallest change that makes the primary AC pass.
3. Make each remaining AC's test pass, one at a time.
4. Run the full verify command and paste its exit code in the handoff.

## VERIFICATION GATES

- Focused, one per case (each supplies the pass for its own AC/TC):
  - `pnpm -C packages/web exec playwright test e2e/sprint-05/cache.spec.ts --grep "AC-1"`
  - `pnpm -C packages/web exec playwright test e2e/sprint-05/cache.spec.ts --grep "TC-1"`
  - `pnpm -C packages/web exec playwright test e2e/sprint-05/cache.spec.ts --grep "TC-2"`
- Affected regression: **BLOCKED**. Playwright exposes no consumer selector — its CLI offers `--grep` and `--last-failed` and nothing that maps a changed source file to the specs that exercise it. Vitest cannot stand in either: `npx vitest related --run --project unit packages/web/wrangler.jsonc` returns `No test files found, exiting with code 0` (measured 2026-11-09), and no root vitest project collects `packages/web/lib/**`, `packages/web/app/**` or `packages/archive/tests/**`, so `packages/web/lib/public-reader/cache.ts` selects nothing either — it is a new file with no consumer edge, and `wrangler.jsonc` is a shared input whose consumers this selection cannot reach. Zero tests executed is not evidence. Fallback, the enclosing suite: `pnpm e2e:web`, which cold-boots the real origin and a real Worker build with run-scoped bindings.
- Schedule: this task has no `integration_obligations`, so `available_after` / `required_by` / `recheck_on` / `recheck_paths` are absent; the field set is empty and the fallback above stands in for it.
- Freshness: a Playwright run is fresh per execution: cache hits are runtime state of a real Worker build with run-scoped bindings, which expires without a source change, so an older green is never cited. Human-gate step 8 is fresh per execution, never reused. A gate receipt is exact-candidate.

## TEST EXECUTION (change-aware)

Lane: Playwright in `packages/web` (`playwright.config.ts`); the spec path is relative to that package. Playwright has no dependency-based selection, so every pass here is a named case run against a real build.

Each case's title carries its AC or TC token verbatim, so `--grep` selects exactly that case. The only AC and both TCs share one spec file, so each command runs one case rather than the whole file. A cache assertion is only meaningful on a second request inside the run, so the case needs the real worker, not a stub.

| Case | Focused command |
|---|---|
| AC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/cache.spec.ts --grep "AC-1"` |
| TC-1 | `pnpm -C packages/web exec playwright test e2e/sprint-05/cache.spec.ts --grep "TC-1"` |
| TC-2 | `pnpm -C packages/web exec playwright test e2e/sprint-05/cache.spec.ts --grep "TC-2"` |

A filter that matches zero cases is BLOCKED, never a pass: Playwright exits 1 with `Error: No tests found.` (measured 2026-11-09), so the run is visibly blocked rather than silently green.

**Affected regression — BLOCKED.** Playwright has no consumer selector at all: `--grep` filters by test title and `--last-failed` by the previous run, and neither maps a changed source file to the specs that exercise it. Vitest cannot cover the gap: `npx vitest related --run --project unit packages/web/wrangler.jsonc` returns `No test files found, exiting with code 0` (measured 2026-11-09), and no root project collects `packages/web/lib/**`, `packages/web/app/**` or `packages/archive/tests/**`. Both changed paths are unreachable by selection — `cache.ts` is created here and `wrangler.jsonc` is a shared input whose consumers this runner cannot select. Zero tests executed is not evidence. Fallback: `pnpm e2e:web`, which cold-boots the real origin and a real Worker build with run-scoped bindings. No saving is claimed for this task.

**Schedule.** No `integration_obligations` exist on this task, so `available_after` / `required_by` / `recheck_on` / `recheck_paths` were not invented; the field set is empty. The fallback above is the schedule: run it when the archive-mode cache policy in `packages/web/lib/public-reader/cache.ts` or the bindings in `packages/web/wrangler.jsonc` first change and again after every later change to either.

**Freshness.** A Playwright run is fresh per execution: cache hits are runtime state of a real Worker build with run-scoped bindings, so a retained green cannot describe a later build and is never cited. Human-gate step 8 observes response headers on the live staging reader and is fresh per execution, never reused. A gate receipt is exact-candidate.

**Reporting.** Report counts separately per class: executed, reused, unaffected, failed, blocked.

## AGENT ASSIGNMENT

planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
Rationale: the feature lives in this suite's package, so its planner owns the contract and its reviewer validates the proof.

## DEPENDENCIES

- **Depends on:** CIR-007 (withdrawn page), CIR-006 (figures)
- **Blocks:** see SPRINT.md dependency waves

## NOTES

Cache policy only.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "CIR-008",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "guardrails": {
    "write_allowed": [
      "packages/web/lib/public-reader/cache.ts",
      "packages/web/wrangler.jsonc",
      "packages/web/e2e/sprint-05/cache.spec.ts"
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
      "text": "The cache cannot serve content for a withdrawn token",
      "verify": "pnpm -C packages/web exec playwright test e2e/sprint-05/cache.spec.ts --grep \"AC-1\"",
      "scenario": {
        "must_observe": "the second response is still withdrawn",
        "must_not_observe": "the failure shell carries no-store",
        "negative_control": "the failure shell carries no-store"
      }
    }
  ]
}
-->
