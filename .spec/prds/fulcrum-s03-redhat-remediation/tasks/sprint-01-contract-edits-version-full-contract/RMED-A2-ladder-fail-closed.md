---
id: RMED-A2
title: Carry the active ladder forward and fail-closed on dropped domains
agent: mastra-implementer
reviewer: mastra-reviewer
planner: mastra-planner
points: 5
wave: B
proposed_by: mastra-planner
status: completed
---

# RMED-A2 — Carry the active ladder forward and fail-closed on dropped domains

Closes CHG-003 (second half). A re-apply that omits an active-ladder domain is
refused with `FULCRUM_LADDER_DOMAIN_DROPPED` unless `--replace-ladder`.

## ACs

- AC-1: `fulcrum:tier-add` then a re-apply of the unchanged contract throws
  `FULCRUM_LADDER_DOMAIN_DROPPED` naming the dropped domain (fail-closed, 0 rows).
- AC-2: `--replace-ladder` makes the same re-apply succeed, dropping the domain.

## Verify

`PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/ladder-guard.test.ts`
