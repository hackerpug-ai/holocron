# TASK: FIX-MCP-004-1 — Add a committed typecheck gate that compiles `tests/unit/**` so MCP-004's type pins are enforced

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** mastra-implementer · **Type:** INFRA · **Points:** 1 · **Wave:** B (independent)
> **Status:** ✅ Completed
> **Commit:** 8a69d1f555e58beb9412fb1fb9307cb826e630d8
> **Priority:** P1 · **Assignee:** mastra-implementer · **Proposed by:** kb-run-sprint driver (from mcp-reviewer cycle-1 escalation on MCP-004)
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

MCP-004 tightened `ShareDocumentOutput` (`shareUrl: string` required, `isPublic: true` literal) and pinned those types with `expectTypeOf`. The mcp-reviewer proved by mutation probe that NO committed gate compiles `tests/unit/**` — root `tsconfig.json` excludes `tests/**/*`, platform's `tsconfig.src.json` covers `src` only, mcp's covers `packages/mcp`, and vitest runs without typecheck mode — so reverting `shareUrl` to optional leaves `Tests 4 passed (4)` and every typecheck gate exit 0. The CAP-BFF-04 tightening can currently regress silently.

Add the missing gate: a `typecheck:tests` script (root `package.json`) backed by a tsconfig that covers `tests/unit/**` (and compiles cleanly against the current tree), so type regressions in unit-test type pins fail a committed, runnable command.

## Why

Type pins that no gate compiles are decoration. One script makes the drift check real: `pnpm typecheck:tests` fails the moment a type pin in `tests/unit/**` stops matching the code.

## How to verify

- **AC-1:** `pnpm typecheck:tests` — exit 0 on the current tree
- **AC-2 (the drift tooth, RED-first):** temporarily apply the reviewer's exact mutation (`shareUrl: string` → `shareUrl?: string` in `packages/mcp/src/tools/storage.ts`), run `pnpm typecheck:tests`, and it MUST FAIL with a type error in `tests/unit/public-share-mcp-tools.test.ts`; revert the mutation and save both runs as evidence. (The mutation is verification scaffolding only — it must NOT remain in the commit; the committed tree has the tight type.)
- **AC-3:** `pnpm typecheck` still exits 0 and `pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts` still prints `Tests  4 passed (4)`

## CRITICAL CONSTRAINTS (Never tier)

- MUST NOT weaken or edit any assertion in `tests/unit/**`, and MUST NOT loosen any product type. The committed tree keeps `shareUrl: string` required.
- The new tsconfig MUST NOT become a whole-repo typecheck that surfaces pre-existing unrelated errors as new gate failures — scope it to what compiles today (`tests/unit/**` plus its imports); if unrelated files under `tests/unit/` carry type errors that predate this sprint, report them in `blockers` rather than suppressing errors with blanket `skipLibCheck`-style widening beyond what the repo already uses.
- MUST NOT edit files outside WRITE-ALLOWED.

## WRITE-ALLOWED:

- `package.json` (add the `typecheck:tests` script only)
- `tsconfig.tests.json` (NEW — the tests type gate; or extend an existing root tsconfig config if one fits)
- `.tmp/FIX-MCP-004-1/**` (evidence)

**WRITE-PROHIBITED:**

- `tests/**`, `packages/**` product source — the mutation in AC-2 is temporary verification scaffolding, reverted before commit
- Any file not explicitly listed in WRITE-ALLOWED

## SPECIFICATION

**Objective.** A committed, runnable type gate covers `tests/unit/**` so the share-tool type pins (and any future ones) are enforced by CI-able command, not by ad-hoc harnesses.

**Success state.** `pnpm typecheck:tests` exits 0 on the tree; the AC-2 mutation makes it fail naming `tests/unit/public-share-mcp-tools.test.ts`; both evidence runs committed under `.tmp/FIX-MCP-004-1/cycle-1/`.
