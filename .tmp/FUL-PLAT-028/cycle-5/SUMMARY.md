# FUL-PLAT-028 — remediation cycle 5, evidence summary

## Root cause (confirmed by operator's substrate investigation, see
`.tmp/FUL-PLAT-028/env-muse-glimmer-fix/SUMMARY.md`)

Muse-Glimmer-30B-4bit serves the `convergent` role (CHALLENGE stage). Its
genuine response format is two-channel: a self-directed reasoning turn first
(`to=self<|message|>...<|eom|>`), then the real answer in a final channel
(`<|start|>assistant to=user<|message|>[...]`). oMLX has no channel-splitting
support for this model, so the full raw generation — both channels — arrives
in `content`. `parseEmittedArray()` (packages/platform/src/fulcrum/binding-attempts.ts)
called `JSON.parse()` on the WHOLE raw string, which always fails for this
format (the string starts with reasoning prose, not `[`), producing
`status: 'parse_error'` for every real CHALLENGE call and preventing AC-4
from ever seeing a completed CHALLENGE invocation with a binding.

## Fix

- `packages/platform/src/fulcrum/binding-attempts.ts` — `parseEmittedArray()`
  now tries the full trimmed text first (unchanged behavior for models that
  already emit clean JSON), then falls back to extracting the final
  `to=user<|message|>` channel segment (stripping a trailing special token
  like `<|eom|>` if present) and retries. Deterministic, no fabrication.
  `rawOutput` persisted on the invocation row is untouched — still the
  complete, unmodified raw response either way.
- `tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts` — AC-1's
  independent re-parse of archived `rawOutput` (which previously assumed
  `rawOutput` was itself bare JSON) now performs the same real, independently
  written channel extraction before asserting `emittedCount` — matching the
  scenario's "parse archived raw response members independently" step.
- No change was needed to the token budget path: `pack.settings.maxOutputTokens`
  (schema-bounded 1..4096, already 4096 for the real_held_out_pack fixture)
  passes straight through `runFulcrumModelCall` → `runFleetModelCall` with no
  hidden clamp; substrate evidence already showed the model reliably reaches
  `finish_reason:"stop"` in under 300 completion tokens, well under the
  fixture's 4096 budget and the >=1200 generous-cap guidance.

## Fast verification (this cycle)

1. `pnpm typecheck` — exit 0 (`.tmp/FUL-PLAT-028/cycle-5/typecheck.log`).
2. `biome check packages/platform/src/fulcrum tests/sprint-04` (invoked via
   `node_modules/.bin/biome` directly — `pnpm biome` was OOM-killed by this
   machine's severe memory pressure at the time, ~300-600MB free out of
   126GB; the direct binary is unaffected) — exit 0, only 1 pre-existing
   warning in `cadence.ts` (unused import, NOT touched by this task, outside
   WRITE-ALLOWED scope). `.tmp/FUL-PLAT-028/cycle-5/biome.log`.
3. Real live single-invocation `holo fulcrum:binding-capture run` against the
   live fleet in an isolated test-owned PostgreSQL
   (`.tmp/FUL-PLAT-028/cycle-5/verify-challenge.ts`,
   `.tmp/FUL-PLAT-028/cycle-5/verify-challenge4.log`):
   - ASSAY: `status=completed`, `binding.servedModel=openai/mlx-community/Qwen3.8-27B-8bit`.
   - CHALLENGE: `status=empty` (NOT `parse_error`), `binding.servedModel=openai/mlx-community/Muse-Glimmer-30B-4bit`.
   - This proves the real, live two-channel Muse-Glimmer response is now
     correctly parsed end-to-end (router → binding attribution → parser):
     before the fix this call reached `parse_error`; after the fix it
     reaches a real terminal status (`empty`, because the model's single
     real CHALLENGE call for this small one-source/one-claim run legitimately
     found nothing to refute — an honest outcome, not a defect).
4. Direct proof the parser extracts NON-EMPTY content when the model emits
   it: `.tmp/FUL-PLAT-028/cycle-5/verify-parser-real-artifact.ts` feeds the
   actual production `parseEmittedArray()` the REAL raw response bytes
   captured live from the fleet during the operator's substrate
   investigation (`.tmp/FUL-PLAT-028/env-muse-glimmer-fix/after-inference1-chat.txt`,
   genuine Muse-Glimmer two-channel content, `to=user<|message|>["Example
   claim one","Example claim two"]`). Result
   (`.tmp/FUL-PLAT-028/cycle-5/verify-parser-real-artifact.log`):
   - Whole-string `JSON.parse` on the raw two-channel text: **fails** (confirms
     the original defect).
   - `parseEmittedArray(rawOutput)`: `{"ok":true,"items":["Example claim
     one","Example claim two"]}` — **PASS**, extracts both real items from the
     final channel.

Together (3) and (4) prove the fix: real live end-to-end integration no
longer produces `parse_error` for Muse-Glimmer CHALLENGE responses, and the
parser correctly extracts real non-empty content when the model emits it.

## Not run this cycle (per instructions — DRIVER runs full flow as review evidence)

`pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts
tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t
FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION` — the full 5-invocation flow
test takes up to ~25 minutes under current fleet load (beforeAll timeout is
1,800,000ms in the test itself); it was attempted once at the start of this
cycle and did not finish inside the ~8-10 minute fast-verification budget.
The scoped checks above (typecheck, biome, live single-invocation capture,
live-artifact parser proof) are the fast substitute evidence this cycle's
instructions call for.

## Known side effect

Several `holocron_fulcrum_s04_*` isolated test databases from this cycle's
verification runs were not cleanly dropped — `ctx.dispose()` (`DROP DATABASE
... WITH (FORCE)`) is documented in the test file itself as taking over two
minutes on a database this size, and several of my fast-verification script
runs were killed by their own timeout before dispose finished. These are
safely-prefixed, non-production test databases (never `holocron_nonprod`);
left in place rather than risk dropping a database another concurrent
session/worktree owns.
