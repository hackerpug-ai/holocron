# FIX-HARNESS-001: Anchor the e2e harness's empty-suite gate so "Running 10 tests" is not an "empty suite"

> **Sprint:** [sprint-03-a-section-of-a-long-document-is-addressable-by-link](./SPRINT.md)
> **Agent:** `nextjs-implementer` · **Type:** FIX · **Points:** 1 · **Wave:** D
> **Status:** ✅ Completed
> **Commit:** 67aff4674084b8f330336d464c85b6635c80cf33 · **Priority:** P0
> **Proposed By:** orchestrator (from READ04-002 cycle-1 blocker)
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## Specification

**Objective.** `scripts/lib/e2e-web/harness.mjs:1162` computes
`const emptySuite = /No tests found/i.test(tail) || /0 tests/i.test(tail);`. The second alternative
is unanchored, so Playwright's normal progress line `Running 10 tests` (or 20, 30, …) matches the
substring `0 tests` and the harness misreports a fully-passing run as an "empty suite" violation,
exiting 1. READ04-002's 5-test spec × 2 projects = exactly 10 tests triggered it; every later
e2e-heavy task in this sprint can too.

**Success state.** The empty-suite gate fires ONLY on genuinely empty runs (`No tests found`, a
Playwright summary reporting 0 total tests, or 0 passed for other reasons per the surrounding
logic), never on a `Running N0 tests` progress line; a 10-test passing run exits 0.

## Critical constraints

**MUST**
- Keep Gate 9's intent intact: a run with `counts.passed <= 0` or a genuinely empty suite is still
  a violation.
- Add a regression test to `scripts/lib/e2e-web/selftest.mjs` (or the selftest's established
  equivalent) covering both directions: `Running 10 tests` + a passing summary is NOT empty; a
  real `No tests found` / 0-total summary IS empty.

**NEVER**
- Never delete or weaken Gate 9 itself.
- Never touch any other gate in harness.mjs.

**STRICTLY**
- Only `scripts/lib/e2e-web/harness.mjs`, `scripts/lib/e2e-web/selftest.mjs`, and
  `.tmp/FIX-HARNESS-001/**` may change.

## Acceptance criteria

#### AC-1 — "Running 10 tests" with a passing summary is not an empty suite

- **TEST_FILE:** `scripts/lib/e2e-web/selftest.mjs`
- **TEST_FUNCTION:** `FIX-HARNESS-001 AC-1 running-10-tests passing summary is not empty-suite`
- **VERIFY:** `node scripts/lib/e2e-web/selftest.mjs -t "FIX-HARNESS-001"` (or the selftest's
  established filter mechanism)

#### AC-2 — A genuinely empty run is still rejected

- **TEST_FILE:** `scripts/lib/e2e-web/selftest.mjs`
- **TEST_FUNCTION:** `FIX-HARNESS-001 AC-2 no-tests-found is still empty-suite`
- **VERIFY:** `node scripts/lib/e2e-web/selftest.mjs -t "FIX-HARNESS-001"`

## Guardrails

- **write_allowed:** `scripts/lib/e2e-web/harness.mjs`, `scripts/lib/e2e-web/selftest.mjs`,
  `.tmp/FIX-HARNESS-001/**`
- G-1: RED evidence (current regex matches `Running 10 tests`) then GREEN (it does not).
- **depends_on:** —
