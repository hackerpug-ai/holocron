---
id: RMED-A3
title: Register the template inside the ladder transaction
agent: mastra-implementer
reviewer: mastra-reviewer
planner: mastra-planner
points: 3
wave: C
proposed_by: mastra-planner
status: completed
---

# RMED-A3 — Register the template inside the ladder transaction

Closes CHG-012. `registerCompiledMissionTemplate` committed in its own
transaction before the ladder `sql.begin`, so a ladder failure left
`mission_templates.latest_version` advanced against the old ladder.

## Change

Extracted `registerCompiledMissionTemplateOn(executor, compiled)` from
`mission/repository.ts` (the executor/transaction seam) and called it INSIDE
`compileFulcrumMissionContract`'s `sql.begin`, so template registration, the
monotonic generation increment, and the ladder writes commit or roll back as
one unit.

## ACs

- AC-1: A ladder INSERT failure (duplicate registrable_domain trips the 0051
  unique index) rolls back the generation increment, zero ladder rows, and the
  template registration — no partial writes.

## Verify

`PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/atomic-apply.test.ts`
