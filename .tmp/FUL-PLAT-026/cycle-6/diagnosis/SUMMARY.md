# FUL-PLAT-026 remediation cycle 6 — identifier wiring for `mission:cycle`

## Driver diagnosis (handed off, real probe, `/tmp/s04-diag/`, DB dropped after)

Calling `holo mission:cycle <capture-run-id> --json` directly on a real
FUL-PLAT-028 binding-capture's `runIds[0]` failed:

```json
{"ok":false,"error":"mission run not found: f0d94189-da28-412a-9b00-bb87e58110f8","code":"MISSION_NOT_FOUND"}
```

(capture `60fd3c4a-fc7e-4466-b2e8-80a8958e0288`, `runIds: ["f0d94189-da28-412a-9b00-bb87e58110f8"]`,
`status: "incomplete"` — every CHALLENGE invocation in that capture was
`provider_error`, the known oMLX CHALLENGE-stage memory race also documented
in `tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts` and
`cycle-5/diagnosis/probe.log`).

## Root cause

Two independent things were true at once, and conflating them produced the
wrong fix target:

1. **Real fleet flakiness (already known, already mitigated):** that
   specific capture never produced a completed ASSAY+CHALLENGE pair, so
   `holo fulcrum:binding-attribution` on it would itself fail closed with
   `FULCRUM_BINDING_UNRESOLVED` (see `cycle-5/diagnosis/probe.log`,
   line 14-19 — this is the *same* capture-reliability problem the test's
   `beforeAll` resilience loop (`EXTRA_CAPTURE_BUDGET`) already retries
   around). This is not an identifier bug.
2. **A real, narrower identifier gap:** `mission:cycle` (`runMissionCycle` in
   `packages/platform/src/mission/cycle.ts`) only ever calls `loadRun`, which
   does a plain `SELECT ... FROM mission_runs WHERE id = ...`. The
   `mission_runs` row for a capture-derived run id is lazily created by
   `ensureCaptureDerivedMissionRun` — but until this cycle, that function was
   ONLY invoked from `runFulcrumBindingAttribution` (the
   `fulcrum:binding-attribution` CLI). `cycle-attribution.ts`'s own docstring
   already promised otherwise: "so the existing `mission:cycle` command (and
   every other run-scoped production surface) can operate on it" — but
   `mission:cycle` never actually called it. Any caller that reaches for
   `mission:cycle` on a capture run id WITHOUT having first called
   `fulcrum:binding-attribution` for that id — exactly what the driver's
   probe did, and a legitimate thing for an operator/script to do — hits
   `MISSION_NOT_FOUND` even when a real completed capture exists.

## Verification (probe 1 — pre-fix, confirms (1) is NOT an identifier bug)

`probe-idwiring-1-attribution-first.ts`: synthetic-but-schema-valid completed
ASSAY+CHALLENGE capture (isolated throwaway DB, dropped at the end) +
`fulcrum:binding-attribution` called FIRST, then `mission:cycle`. Result
against the pre-fix code: `ATTRIBUTION_EXIT 0`, then `mission:cycle` got past
`loadRun` (no `MISSION_NOT_FOUND`; it was killed by an 8s probe timeout mid
real-fleet-call, which is the *expected* next step, not the bug). This
confirms `ensureCaptureDerivedMissionRun` already worked correctly for the
"attribution-then-cycle" order the real AC-2 test itself uses — the fleet
flakiness in (1) is what actually blocked cycle-5's own probe from reaching
this call at all.

## Fix (product side — closes gap (2))

`packages/platform/src/fulcrum/cycle-attribution.ts`:
- Extracted the existing capture-lookup query out of `deriveInitialCycleFromCapture`
  into `findCaptureForRun` (DRY — no behavior change).
- Added `ensureMissionRunForCaptureRun(sql, runId)`: a no-op when
  `mission_runs` already has the row (the normal runtime-launched case), a
  no-op when no capture names this run id (an unknown id — callers still
  fail closed with their own not-found error), and otherwise calls the
  existing `ensureCaptureDerivedMissionRun` to create the row. Zero network
  or model-provider calls — same guarantee as everything else in this file.

`packages/platform/src/mission/cycle.ts`:
- `runMissionCycle` now calls `ensureMissionRunForCaptureRun(sql, normalized)`
  before `loadRun`, so a capture-derived run id resolves directly — no
  hidden dependency on `fulcrum:binding-attribution` having run first.

## Verification (probe 2 — post-fix, confirms gap (2) is closed)

`probe-idwiring-2-direct-no-attribution.ts`: same synthetic completed
capture, but `mission:cycle` is called DIRECTLY on the raw capture run id —
**no** `fulcrum:binding-attribution` call at all (the exact sequence the
driver's diagnosis exercised). Result (`probe-2-post-fix.log`):
`CONTAINS_MISSION_NOT_FOUND false` — the run resolves and the command
proceeds to the real fleet call (killed by the 8s probe timeout, not by a
not-found error).

## Verification gates

- `pnpm typecheck` — exit 0.
- `./node_modules/.bin/biome check --no-errors-on-unmatched packages/platform/src/fulcrum tests/sprint-04` —
  "Checked 25 files in 25ms. No fixes applied." exit 0. (Note: the `pnpm biome`
  wrapper itself OOM'd repeatedly on this box under concurrent worktree load —
  ran the `node_modules/.bin/biome` binary directly instead; same check, same
  config, same result.)
- Full real capture + `mission:cycle` integration run
  (`tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts`) is NOT
  re-run here — it needs a real 20-90 min fleet capture and is the driver's
  own full-suite gate, not a cycle-local smoke check.
