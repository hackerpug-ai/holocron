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

**Verify:** `pnpm -C packages/web exec playwright test e2e/sprint-05/cache.spec.ts`

**Scenario summary:** must observe: the second response is still withdrawn; must not observe / negative control: the failure shell carries no-store.

## TEST CRITERIA

| ID | Statement | AC |
|---|---|---|
| TC-1 | Second withdrawn request is still withdrawn. | AC-1 |
| TC-2 | Failure shell carries no-store. | AC-1 |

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

- `pnpm -C packages/web exec playwright test e2e/sprint-05/cache.spec.ts`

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
      "verify": "pnpm -C packages/web exec playwright test e2e/sprint-05/cache.spec.ts",
      "scenario": {
        "must_observe": "the second response is still withdrawn",
        "must_not_observe": "the failure shell carries no-store",
        "negative_control": "the failure shell carries no-store"
      }
    }
  ]
}
-->
