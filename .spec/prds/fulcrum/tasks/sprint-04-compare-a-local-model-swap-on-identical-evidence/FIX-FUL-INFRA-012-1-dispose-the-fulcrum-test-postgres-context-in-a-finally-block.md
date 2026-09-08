# Task FIX-FUL-INFRA-012-1: Dispose the Fulcrum test Postgres context in a finally block

> Sprint: [Sprint 04](./SPRINT.md)
> Status: ✅ Completed
> Commit: 426db4a14154845da361dbf7ad8319c72993215f
> Type: FIX
> Priority: P1
> Points: 1
> Assignee: devops-engineer
> Reviewer: mastra-reviewer
> Proposed By: kb-run-sprint driver (from FUL-INFRA-012 cycle-2 review)
> Remediated By: devops-engineer
> TDD Mode: red_first
> RED_GREEN_REQUIRED: yes

## What this does

Harden `tests/sprint-04/harness.test.ts` (and `tests/harness/fulcrum-fixtures.ts` only if the
helper must change) so every `createFulcrumTestContext()` usage disposes its real isolated
Postgres database even when an assertion fails or the test times out mid-run.

## Why

The FUL-INFRA-012 cycle-2 reviewer observed 4 leaked `holocron_fulcrum_s04_*` databases on this
shared host after a failed AC-5 run: `harness.test.ts` calls `await ctx.dispose()` inline inside
its `try` block, so any assertion failure or timeout between context creation and that line leaks
the real, uniquely-named database and its open connection pool. Waves B–I reuse this fixture on
the same shared box; leaked pools already caused real DDL-lock/statement-timeout contention during
FUL-INFRA-012's own verification runs.

## How to verify

- `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FIX-FUL-INFRA-012-1 disposes the test database when an assertion fails"` — a test that creates a real context, performs a deliberately failing assertion inside the guarded block, and then proves (via an independent admin connection, after the failure surfaced) that the uniquely-named database no longer exists.

## Scope

- tests/sprint-04/harness.test.ts
- tests/harness/fulcrum-fixtures.ts (only if the dispose guarantee belongs in the helper)

## Acceptance criteria

### AC-1: Real disposal on failure [PRIMARY]

GIVEN: the Sprint 04 harness lane and a real `createFulcrumTestContext()` database.

WHEN: an assertion inside a test using the fixture fails (or the test aborts) after context creation.

THEN: the uniquely-named `holocron_fulcrum_s04_*` database and its connection pool are still
disposed — proven by an independent admin connection listing databases after the failure — and no
`holocron_fulcrum_s04_*` databases remain that the failing run created.

VERIFY: `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FIX-FUL-INFRA-012-1 disposes the test database when an assertion fails"`

TEST_FILE: `tests/sprint-04/harness.test.ts`

TEST_FUNCTION: `FIX-FUL-INFRA-012-1 disposes the test database when an assertion fails`

## Critical constraints

- MUST NOT weaken, skip, or delete any existing FUL-INFRA-012 AC test; the six existing AC cases stay intact and green.
- MUST use real PostgreSQL only; no mocks of the dispose path.
- MUST NOT leave any new `holocron_fulcrum_s04_*` database behind by this task's own runs.
- STRICTLY stay within the Scope list; preserve the root React Native setup and all other lanes.

## Dependencies

```json
{
  "depends_on": [],
  "blocks": []
}
```
