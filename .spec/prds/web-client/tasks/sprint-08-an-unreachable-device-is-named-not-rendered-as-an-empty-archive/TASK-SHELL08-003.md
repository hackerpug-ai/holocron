# TASK: SHELL08-003 — Harness modes for the two run-worlds: E2E_SEED_MODE=empty and --no-playwright hold

> **Sprint:** [sprint-08-an-unreachable-device-is-named-not-rendered-as-an-empty-archive](./SPRINT.md)
> **AGENT:** planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> Status: ✅ Completed

Commit: 73b1dc7290f6c058a5b24f49f200a8a8c9505f28
> **POINTS:** 2 · **TYPE:** INFRA · **WAVE:** B · **STATUS:** Backlog · **PRIORITY:** P1
> **PROPOSED-BY:** nextjs-planner · **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no
> (validated: validate_scenario.py — zero CRITICAL/HIGH; flow closure — owned/verified)

## BACKGROUND



## CRITICAL CONSTRAINTS (Never tier)

- MUST: Defaults byte-identical when absent: with no E2E_SEED_MODE and no --no-playwright, the harness's seed lines, pass invocation, and output are unchanged — the sprint gate's own default run is the regression proof; the only behavioral deltas appear behind the new env/flag
- MUST: DATABASE_URL must point at a PRIVATE Postgres cluster for every verify run — the empty-mode reset wipes the same tables the full reset does; never the shared holocron_nonprod (seed-collision rule); use the 127.0.0.1 literal, not localhost
- MUST: The harness never fabricates seed state: empty mode's 0/0 must come from the real seed CLI's --no-documents report, never from a harness-side DELETE or an accepted-any-report relaxation
- MUST: Write scope is exactly scripts/lib/e2e-web/harness.mjs — no spec files, no policy files, no seed CLI changes (PLAT08-001 owns the flag)

—

—

## SPECIFICATION

**Objective:** Make the two run-worlds of sprint-08's edge flow bootable as one command each: a genuinely empty archive (0 documents, 0 document_assets, everything else per the full fixture) and a playwright-free hold that still bootstraps the operator.

**Success state:** Real harness runs prove all three behaviors: empty mode's held boot prints the 0/0 seed line, the Gate 6b bootstrap line, zero Playwright lines, the holding line, and exits 0 on stdin close; default/full boots print the unchanged 19/6 line; a bogus E2E_SEED_MODE exits 2 with the named error; and a real empty full-run's Gate-10 restore line reports (documents=0 document_assets=0) — the restore never silently re-seeds 19 rows into the empty world.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — E2E_SEED_MODE=empty threads --no-documents through the boot seed gate

**GIVEN** a private Postgres cluster, a healthy external origin on 14112, and PLAT08-001's --no-documents flag landed  
**WHEN** E2E_SEED_MODE=empty E2E_ORIGIN_MODE=external E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold runs  
**THEN** the boot seed gate invokes the real seed CLI WITH --no-documents and its pass line reads (documents=0 document_assets=0); the full/absent forms of the same boot read (documents=19 document_assets=6) unchanged; E2E_SEED_MODE=bogus exits 2 with a named validation error before any database work

| Field | Value |
|---|---|
| Primary | `False` |
| Test file | `packages/web/e2e/sprint-08/shell08-003-harness-modes.test.mjs` |
| Test function | `SHELL08-003 AC-1 E2E_SEED_MODE threads --no-documents through the boot seed gate (empty 0/0; full and unset 19/6; bogus exits 2 named)` |
| Tier | `integration` |
| Verification service | `the real harness against a private Postgres 18 cluster, the real Hono origin, the real seed CLI entrypoint (holo.ts seed:e2e --reset [--no-documents] --json)` |
| Surface policy | `n/a (harness run-mode check, not a governed Playwright spec)` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-003-harness-modes.test.mjs -t "SHELL08-003 AC-1"` |

<details><summary>SCENARIO (validated: zero CRITICAL/HIGH)</summary>

- **tier**: integration · **topology**: single-node · **service**: real harness run: real seed CLI + real Postgres + real external origin + real worker boot
- **negative control** — would fail if: - empty mode ignores the env and seeds 19/6 (the pre-task world — flow-2 run A is unbootable)
- the gate parse is a STUB that ignores E2E_SEED_MODE (declared empty, observed 19 documents — the env is read or defaulted but never threaded into the seed command)
- empty mode relaxes the gate to accept any report (a fabricated 0/0 that never ran the CLI would pass — banned)
- an invalid E2E_SEED_MODE silently falls back to full instead of failing fast
- **evidence**: stdout (capture required: True)
- **case 1** — start `empty_archive_held_stack`: user → - boot the origin on 14112 and write /tmp/s08-origin.pid
- run the empty-mode held boot
- read the seed-gate, bootstrap, playwright, and holding lines
- repeat with E2E_SEED_MODE=full and unset
- run E2E_SEED_MODE=bogus
  - must_observe:   * empty boot: the literal '(documents=0 document_assets=0)' in the seed-gate pass line
  * full and unset boots: the literal '(documents=19 document_assets=6)'
  * bogus: exit 2 with an error naming E2E_SEED_MODE (boot|external-style validation)
  - must_not_observe:   * empty boot: the wrong-world signature '(documents=19 document_assets=6)' where E2E_SEED_MODE=empty is declared
  * the seed gate rejecting the 0/0 report ('does not carry the sprint fixture')
  * bogus: any seed command invocation

</details>

### AC-2 — --no-playwright holds with Gate 6b bootstrapped and zero Playwright passes; defaults untouched

**GIVEN** the same private cluster and healthy external origin  
**WHEN** pnpm e2e:web --no-playwright --hold runs (and --no-playwright alone), then stdin closes  
**THEN** stdout carries the Gate 6b operator-bootstrap line and the services-ready line, zero 'running the Playwright' lines, a named skip line, and the holding line; stdin close exits 0; with neither new flag, the default run's behavior is unchanged (the passes run — proven by the sprint gate's own default run; task-level proof of the default path is the unchanged 19/6 seed line plus the untouched Gate-8 code path)

| Field | Value |
|---|---|
| Primary | `False` |
| Test file | `packages/web/e2e/sprint-08/shell08-003-harness-modes.test.mjs` |
| Test function | `SHELL08-003 AC-2 --no-playwright runs Gate 6b and services-ready, runs zero Playwright passes, holds, exits 0 on stdin close; defaults untouched` |
| Tier | `integration` |
| Verification service | `the real harness: real worker boot, real D1 bootstrap via the real sign-up endpoint (auth-bootstrap.mjs), real external origin` |
| Surface policy | `n/a (harness run-mode check, not a governed Playwright spec)` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-003-harness-modes.test.mjs -t "SHELL08-003 AC-2"` |

<details><summary>SCENARIO (validated: zero CRITICAL/HIGH)</summary>

- **tier**: integration · **topology**: single-node · **service**: real harness run end-to-end minus the browser passes
- **negative control** — would fail if: - --no-playwright skips Gate 6b (the browser flow legs then cannot sign in against the held stack)
- the skip is a STUB that bypasses Gate 6b too (no bootstrapping-operator line — the direct flow invocations would then have no credential)
- --no-playwright exits immediately instead of holding (the flow legs need the stack up)
- the default (no-flag) path changes: any diff in the default run's gate sequence or lines
- **evidence**: stdout (capture required: True)
- **case 1** — start `full_corpus_held_stack`: user → - run pnpm e2e:web --no-playwright --hold with the external origin up
- inspect stdout for the four marker lines
- close stdin
  - must_observe:   * 'e2e-web: bootstrapping the operator credential' present (Gate 6b ran)
  * 'e2e-web: services ready — origin http://127.0.0.1:14112' present
  * the exact literal line 'e2e-web: playwright passes skipped by --no-playwright (stack ready; Gate 6b bootstrapped)' (the skip line this task implements, one expression, both facts)
  * 'e2e-web: holding' present; stdin close exits 0
  - must_not_observe:   * any 'e2e-web: running the Playwright' line
  * a summary-violations or restore line (Gates 9/10 skipped with the passes)
  * a default (no-flag) run printing 0 'running the Playwright' lines — where the pass should run it must run; 0 playwright pass lines under the default invocation is the broken-defaults signature

</details>

### AC-3 — The Gate-10 restore re-check honors empty mode — the restore never re-seeds 19 rows into the empty world

**GIVEN** E2E_SEED_MODE=empty and a full harness run WITH Playwright (the only path that reaches Gate 10)  
**WHEN** the run reaches the post-journey corpus restore  
**THEN** the restore invokes the seed CLI with --no-documents and its line reads 'corpus restored in Ns (documents=0 document_assets=0)'; the run then exits 1 at the summary gate (the suites legitimately fail against an empty archive — expected), but the restore line proves the re-check's expectation moved with the mode

| Field | Value |
|---|---|
| Primary | `False` |
| Test file | `packages/web/e2e/sprint-08/shell08-003-harness-modes.test.mjs` |
| Test function | `SHELL08-003 AC-3 the Gate-10 restore re-check honors empty mode — the restore line reports (documents=0 document_assets=0), never a silent 19/6 re-seed (real full run; expected exit 1 from summary violations)` |
| Tier | `integration` |
| Verification service | `a real full harness run (both Playwright passes) against the empty-seeded private cluster — the suites fail honestly against 0 documents; the restore gate's threading is what this AC observes` |
| Surface policy | `n/a (harness run-mode check, not a governed Playwright spec)` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-003-harness-modes.test.mjs -t "SHELL08-003 AC-3" (long-running: spawns the harness WITH Playwright in empty mode; generous bun:test timeout)` |

<details><summary>SCENARIO (validated: zero CRITICAL/HIGH)</summary>

- **tier**: integration · **topology**: single-node · **service**: real harness full run: real seed CLI restore against real Postgres
- **negative control** — would fail if: - the restore re-seeds the full 19/6 corpus into the empty world (the unthreaded :1671 behavior — the empty world silently destroyed after the journey)
- the re-check rejects the 0/0 restore with 'the post-journey seed restore does not carry the sprint fixture'
- the restore gate is a STUB that re-checks the hardcoded {19,6} constants instead of the mode's expectations (the flag threaded into the command but the expected values left static — mode-aware seed, frozen gate)
- **evidence**: stdout (capture required: True)
- **case 1** — start `empty_archive_held_stack`: user → - run the harness WITHOUT --no-playwright/--hold in empty mode (long run: both passes execute and fail against the empty archive)
- read the Gate-10 restore line from the log
  - must_observe:   * 'corpus restored in Ns (documents=0 document_assets=0)'
  * overall exit 1 attributed to Playwright summary violations (the expected, honest failure of specs that need 19 documents)
  - must_not_observe:   * the wrong-world literal '(documents=19 document_assets=6)' appearing in the restore line while E2E_SEED_MODE=empty is declared
  * 'the post-journey seed restore does not carry the sprint fixture'

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|---|---|---|---|
| TC-1 | Empty boot prints the 0/0 seed-gate line; full and unset print 19/6; bogus exits 2 named. | AC-1 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-003-harness-modes.test.mjs -t "SHELL08-003 AC-1"` |
| TC-2 | --no-playwright boots Gate 6b + services-ready, runs zero Playwright lines, holds, exits 0 on stdin close. | AC-2 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-003-harness-modes.test.mjs -t "SHELL08-003 AC-2"` |
| TC-3 | The Gate-10 restore re-check reports 0/0 in empty mode (never a silent 19/6 re-seed). | AC-3 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-003-harness-modes.test.mjs -t "SHELL08-003 AC-3"` |
| TC-4 | The diff threads both seed gates through one mode resolution — no duplicated constants (EXPECTED_SEED derives from the mode at both :780 and :1671 call sites). | AC-1 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-003-harness-modes.test.mjs -t "SHELL08-003 AC-3" (the 0/0 restore line IS the observable that both seed gates derive their expectations from one mode source — the duplicated-constants failure mode fails here as the 19/6 restore line)` |

## READING LIST (canonical pattern first)

- scripts/lib/e2e-web/harness.mjs:760-792 [BOOT SEED GATE — the EXPECTED_SEED comparison and the 'seed gate passed in' pass line the mode threads]
- scripts/lib/e2e-web/harness.mjs:1648-1680 [RESTORE RE-CHECK — the second EXPECTED_SEED comparison and the 'corpus restored in' line]
- scripts/lib/e2e-web/harness.mjs:216-246 [parseOptions — harnessFlags set, env parsing, and the originMode exit-2 validation the E2E_SEED_MODE validation mirrors]
- scripts/lib/e2e-web/harness.mjs:1400-1449 [HOLD BLOCK — 'services ready' line at :1396-1398 and the stdin-close hold the --no-playwright mode joins]
- scripts/lib/e2e-web/harness.mjs:1016-1080 [GATE 6b — the operator bootstrap that --no-playwright must still run]

## GUARDRAILS

**WRITE-ALLOWED:**
- scripts/lib/e2e-web/harness.mjs (MODIFY)
- packages/web/e2e/sprint-08/shell08-003-harness-modes.test.mjs (NEW)

**WRITE-PROHIBITED:**
- packages/platform/src/cli/holo.ts — PLAT08-001's --no-documents flag; consumed read-only
- packages/web/e2e/**, packages/web/playwright.config.ts, .spec/e2e-policy/** — SHELL08-004's
- packages/web/app/**, packages/web/components/** — SHELL08-002's / DESIGN08-001's
- Any file not explicitly listed in write_allowed

**SUPERSEDES:** —

## CODE PATTERN (from boundary contracts)

**Pattern:** Env-validated mode + derived expectations: seedMode = env.E2E_SEED_MODE ?? 'full'; if not 'empty'|'full' print named error + process.exit(2); expectedSeed = seedMode === 'empty' ? {documents: 0, document_assets: 0} : EXPECTED_SEED; seedArgs = seedMode === 'empty' ? [...base, '--no-documents'] : base — used at BOTH the boot gate and the restore gate.

**Source:** the harness's own originMode validation (:243-245) and EXPECTED_SEED single-constant precedent (:190)

**Anti-pattern:** Two independent if (emptyMode) branches at the two gates (they drift); accepting a missing report in empty mode (fabricated 0/0); --no-playwright skipping Gate 6b or exiting instead of holding.

**References:** - scripts/lib/e2e-web/harness.mjs parseOptions/originMode validation (the exact fast-fail shape)
- the hold block's stdin-close contract

**Interaction notes:**
- R
- e
- s
- o
- l
- v
- e
-  
- t
- h
- e
-  
- m
- o
- d
- e
-  
- O
- N
- C
- E
-  
- i
- n
-  
- p
- a
- r
- s
- e
- O
- p
- t
- i
- o
- n
- s
-  
- (
- o
- p
- t
- i
- o
- n
- s
- .
- s
- e
- e
- d
- M
- o
- d
- e
-  
- +
-  
- a
-  
- d
- e
- r
- i
- v
- e
- d
-  
- e
- x
- p
- e
- c
- t
- e
- d
- S
- e
- e
- d
-  
- o
- b
- j
- e
- c
- t
-  
- a
- n
- d
-  
- s
- e
- e
- d
- A
- r
- g
- s
-  
- a
- r
- r
- a
- y
- )
- ;
-  
- b
- o
- t
- h
-  
- s
- e
- e
- d
-  
- c
- a
- l
- l
-  
- s
- i
- t
- e
- s
-  
- c
- o
- n
- s
- u
- m
- e
-  
- i
- t
-  
- s
- o
-  
- t
- h
- e
-  
- t
- w
- o
-  
- g
- a
- t
- e
- s
-  
- c
- a
- n
-  
- n
- e
- v
- e
- r
-  
- d
- i
- s
- a
- g
- r
- e
- e
- .
-  
- -
- -
- n
- o
- -
- p
- l
- a
- y
- w
- r
- i
- g
- h
- t
-  
- j
- o
- i
- n
- s
-  
- t
- h
- e
-  
- e
- x
- i
- s
- t
- i
- n
- g
-  
- h
- o
- l
- d
-  
- c
- o
- n
- d
- i
- t
- i
- o
- n
-  
- (
- h
- o
- l
- d
-  
- |
- |
-  
- !
- p
- l
- a
- y
- w
- r
- i
- g
- h
- t
- )
-  
- p
- l
- a
- c
- e
- d
-  
- B
- E
- F
- O
- R
- E
-  
- G
- a
- t
- e
-  
- 8
- ,
-  
- w
- h
- i
- c
- h
-  
- b
- y
-  
- c
- o
- n
- s
- t
- r
- u
- c
- t
- i
- o
- n
-  
- k
- e
- e
- p
- s
-  
- G
- a
- t
- e
- s
-  
- 1
- -
- 7
-  
- (
- i
- n
- c
- l
- u
- d
- i
- n
- g
-  
- 6
- b
- )
-  
- a
- n
- d
-  
- s
- k
- i
- p
- s
-  
- 8
- /
- 9
- /
- 1
- 0
- ;
-  
- p
- r
- i
- n
- t
-  
- o
- n
- e
-  
- n
- a
- m
- e
- d
-  
- s
- k
- i
- p
-  
- l
- i
- n
- e
-  
- s
- o
-  
- t
- h
- e
-  
- l
- o
- g
-  
- s
- t
- a
- t
- e
- s
-  
- t
- h
- e
-  
- m
- o
- d
- e
- .
-  
- T
- h
- e
-  
- c
- a
- n
- o
- n
- i
- c
- a
- l
-  
- s
- p
- r
- i
- n
- t
-  
- i
- n
- v
- o
- c
- a
- t
- i
- o
- n
-  
- i
- s
-  
- -
- -
- n
- o
- -
- p
- l
- a
- y
- w
- r
- i
- g
- h
- t
-  
- -
- -
- h
- o
- l
- d
- ;
-  
- e
- a
- c
- h
-  
- f
- l
- a
- g
-  
- a
- l
- o
- n
- e
-  
- m
- u
- s
- t
-  
- a
- l
- s
- o
-  
- b
- e
- h
- a
- v
- e
-  
- s
- a
- n
- e
- l
- y
-  
- (
- -
- -
- n
- o
- -
- p
- l
- a
- y
- w
- r
- i
- g
- h
- t
-  
- i
- m
- p
- l
- i
- e
- s
-  
- h
- o
- l
- d
-  
- s
- e
- m
- a
- n
- t
- i
- c
- s
- )
- .

## AGENT INSTRUCTIONS (TDD Flow)

Follow the TDD flow per AC bead (skipped); RED evidence before GREEN; every AC's verify command is its GREEN proof.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

1. **Empty boot GREEN** — `AC-1 verify (empty/full/unset/bogus boot matrix)`
   - Expected: 0/0 line in empty, 19/6 in full and unset, exit 2 named on bogus
1. **No-playwright hold GREEN** — `AC-2 verify (marker-line counts; stdin close)`
   - Expected: bootstrap=1, playwright-lines=0, services-ready=1, holding=1, exit 0
1. **Restore threading GREEN** — `AC-3 verify (real empty full-run log)`
   - Expected: 'corpus restored in Ns (documents=0 document_assets=0)'; overall exit 1 from summary violations is the expected honest outcome
1. **Default-path identity** — `E2E_ORIGIN_MODE=external E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold (no E2E_SEED_MODE) — grep the 19/6 line; full Playwright default behavior is re-proven by the sprint gate's own default run`
   - Expected: 19/6 seed line byte-identical; Gate-8 code path untouched when the flag is absent
1. **Scope compliance** — `git diff --name-only`
   - Expected: exactly scripts/lib/e2e-web/harness.mjs

## AGENT ASSIGNMENT

- **planner**: `nextjs-planner`
- **implementer**: `nextjs-implementer` — The harness is the e2e-web lane's boot machinery and its consumer for this sprint is the browser-flow world (SHELL08-004) — the nextjs lane owns it alongside its specs (SHELL07-005/009 precedent). Two modes, one file, threading PLAT08-001's seed flag through both seed gates.
- **reviewer**: `nextjs-reviewer`

## REVIEW CRITERIA

**Must pass:**
—

**Should verify:**
—

## DEPENDENCIES

- **depends_on**: ['PLAT08-001']
- **blocks**: ['SHELL08-004']

**Boundary contracts:**
- PLAT08-001: `holo seed:e2e --reset --no-documents --json` reports {ok: true, documents: 0, document_assets: 0} through the real seed entrypoint
- Sprint-07 landed contract (unchanged): default boot prints `e2e-web: seed gate passed in Ns (documents=19 document_assets=6)`; Gate 6b prints `e2e-web: bootstrapping the operator credential (...)`; the hold block prints `e2e-web: holding — close stdin for a clean stop (exit 0)...`; services-ready prints `e2e-web: services ready — origin <url> (pid external), worker ...`
- Gate ordering is fixed: --no-playwright NEVER skips Gate 6b (the operator credential must exist for the browser flow legs that drive the held stack)

## NOTES

—

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "SHELL08-003",
 "tdd_mode": "skipped",
 "verification_policy": {
  "requires_tests": false,
  "requires_red_evidence": false,
  "requires_seeded_evidence": false
 },
 "fixtures": {
  "full_corpus_held_stack": {
   "description": "Held harness with the 19-document full seed, external origin on 14112, worker on 8788",
   "seed_method": "cli",
   "records": [
    "origin: HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key PORT=14112 DATABASE_URL=$DATABASE_URL nohup bun packages/platform/src/index.ts, pid in /tmp/s08-origin.pid, GET /health 200",
    "stack: E2E_ORIGIN_MODE=external E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold — seed line (documents=19 document_assets=6)"
   ]
  },
  "empty_archive_held_stack": {
   "description": "Same held stack with E2E_SEED_MODE=empty: the real seed CLI's --no-documents leaves 0 document rows and 0 document_assets, everything else per v19",
   "seed_method": "cli",
   "records": [
    "stack: E2E_SEED_MODE=empty E2E_ORIGIN_MODE=external E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold",
    "seed line: 'e2e-web: seed gate passed in Ns (documents=0 document_assets=0)'",
    "stdout contains the Gate 6b bootstrap line, zero 'running the Playwright' lines, and the holding line; closing stdin exits 0"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-08/shell08-003-harness-modes.test.mjs",
   "test_function": "SHELL08-003 AC-1 E2E_SEED_MODE threads --no-documents through the boot seed gate (empty 0/0; full and unset 19/6; bogus exits 2 named)",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-003-harness-modes.test.mjs -t \"SHELL08-003 AC-1\"",
   "test_tier": "integration",
   "verification_service": "the real harness against a private Postgres 18 cluster, the real Hono origin, the real seed CLI entrypoint (holo.ts seed:e2e --reset [--no-documents] --json)",
   "unit_test_justified": null,
   "surface_policy": "n/a (harness run-mode check, not a governed Playwright spec)",
   "scenario": {
    "tier": "integration",
    "test_tier": "integration",
    "verification_service": "real harness run: real seed CLI + real Postgres + real external origin + real worker boot",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "empty mode ignores the env and seeds 19/6 (the pre-task world — flow-2 run A is unbootable)",
      "the gate parse is a STUB that ignores E2E_SEED_MODE (declared empty, observed 19 documents — the env is read or defaulted but never threaded into the seed command)",
      "empty mode relaxes the gate to accept any report (a fabricated 0/0 that never ran the CLI would pass — banned)",
      "an invalid E2E_SEED_MODE silently falls back to full instead of failing fast"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "empty_archive_held_stack",
      "action": {
       "actor": "user",
       "steps": [
        "boot the origin on 14112 and write /tmp/s08-origin.pid",
        "run the empty-mode held boot",
        "read the seed-gate, bootstrap, playwright, and holding lines",
        "repeat with E2E_SEED_MODE=full and unset",
        "run E2E_SEED_MODE=bogus"
       ]
      },
      "end_state": {
       "must_observe": [
        "empty boot: the literal '(documents=0 document_assets=0)' in the seed-gate pass line",
        "full and unset boots: the literal '(documents=19 document_assets=6)'",
        "bogus: exit 2 with an error naming E2E_SEED_MODE (boot|external-style validation)"
       ],
       "must_not_observe": [
        "empty boot: the wrong-world signature '(documents=19 document_assets=6)' where E2E_SEED_MODE=empty is declared",
        "the seed gate rejecting the 0/0 report ('does not carry the sprint fixture')",
        "bogus: any seed command invocation"
       ]
      }
     }
    ]
   },
   "type": "acceptance_criterion",
   "description": "",
   "maps_to_ac": null
  },
  {
   "id": "AC-2",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-08/shell08-003-harness-modes.test.mjs",
   "test_function": "SHELL08-003 AC-2 --no-playwright runs Gate 6b and services-ready, runs zero Playwright passes, holds, exits 0 on stdin close; defaults untouched",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-003-harness-modes.test.mjs -t \"SHELL08-003 AC-2\"",
   "test_tier": "integration",
   "verification_service": "the real harness: real worker boot, real D1 bootstrap via the real sign-up endpoint (auth-bootstrap.mjs), real external origin",
   "unit_test_justified": null,
   "surface_policy": "n/a (harness run-mode check, not a governed Playwright spec)",
   "scenario": {
    "tier": "integration",
    "test_tier": "integration",
    "verification_service": "real harness run end-to-end minus the browser passes",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "--no-playwright skips Gate 6b (the browser flow legs then cannot sign in against the held stack)",
      "the skip is a STUB that bypasses Gate 6b too (no bootstrapping-operator line — the direct flow invocations would then have no credential)",
      "--no-playwright exits immediately instead of holding (the flow legs need the stack up)",
      "the default (no-flag) path changes: any diff in the default run's gate sequence or lines"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "full_corpus_held_stack",
      "action": {
       "actor": "user",
       "steps": [
        "run pnpm e2e:web --no-playwright --hold with the external origin up",
        "inspect stdout for the four marker lines",
        "close stdin"
       ]
      },
      "end_state": {
       "must_observe": [
        "'e2e-web: bootstrapping the operator credential' present (Gate 6b ran)",
        "'e2e-web: services ready — origin http://127.0.0.1:14112' present",
        "the exact literal line 'e2e-web: playwright passes skipped by --no-playwright (stack ready; Gate 6b bootstrapped)' (the skip line this task implements, one expression, both facts)",
        "'e2e-web: holding' present; stdin close exits 0"
       ],
       "must_not_observe": [
        "any 'e2e-web: running the Playwright' line",
        "a summary-violations or restore line (Gates 9/10 skipped with the passes)",
        "a default (no-flag) run printing 0 'running the Playwright' lines — where the pass should run it must run; 0 playwright pass lines under the default invocation is the broken-defaults signature"
       ]
      }
     }
    ]
   },
   "type": "acceptance_criterion",
   "description": "",
   "maps_to_ac": null
  },
  {
   "id": "AC-3",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-08/shell08-003-harness-modes.test.mjs",
   "test_function": "SHELL08-003 AC-3 the Gate-10 restore re-check honors empty mode — the restore line reports (documents=0 document_assets=0), never a silent 19/6 re-seed (real full run; expected exit 1 from summary violations)",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-003-harness-modes.test.mjs -t \"SHELL08-003 AC-3\" (long-running: spawns the harness WITH Playwright in empty mode; generous bun:test timeout)",
   "test_tier": "integration",
   "verification_service": "a real full harness run (both Playwright passes) against the empty-seeded private cluster — the suites fail honestly against 0 documents; the restore gate's threading is what this AC observes",
   "unit_test_justified": null,
   "surface_policy": "n/a (harness run-mode check, not a governed Playwright spec)",
   "scenario": {
    "tier": "integration",
    "test_tier": "integration",
    "verification_service": "real harness full run: real seed CLI restore against real Postgres",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the restore re-seeds the full 19/6 corpus into the empty world (the unthreaded :1671 behavior — the empty world silently destroyed after the journey)",
      "the re-check rejects the 0/0 restore with 'the post-journey seed restore does not carry the sprint fixture'",
      "the restore gate is a STUB that re-checks the hardcoded {19,6} constants instead of the mode's expectations (the flag threaded into the command but the expected values left static — mode-aware seed, frozen gate)"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "empty_archive_held_stack",
      "action": {
       "actor": "user",
       "steps": [
        "run the harness WITHOUT --no-playwright/--hold in empty mode (long run: both passes execute and fail against the empty archive)",
        "read the Gate-10 restore line from the log"
       ]
      },
      "end_state": {
       "must_observe": [
        "'corpus restored in Ns (documents=0 document_assets=0)'",
        "overall exit 1 attributed to Playwright summary violations (the expected, honest failure of specs that need 19 documents)"
       ],
       "must_not_observe": [
        "the wrong-world literal '(documents=19 document_assets=6)' appearing in the restore line while E2E_SEED_MODE=empty is declared",
        "'the post-journey seed restore does not carry the sprint fixture'"
       ]
      }
     }
    ]
   },
   "type": "acceptance_criterion",
   "description": "",
   "maps_to_ac": null
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "Empty boot prints the 0/0 seed-gate line; full and unset print 19/6; bogus exits 2 named.",
   "maps_to_ac": "AC-1",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-003-harness-modes.test.mjs -t \"SHELL08-003 AC-1\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "--no-playwright boots Gate 6b + services-ready, runs zero Playwright lines, holds, exits 0 on stdin close.",
   "maps_to_ac": "AC-2",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-003-harness-modes.test.mjs -t \"SHELL08-003 AC-2\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The Gate-10 restore re-check reports 0/0 in empty mode (never a silent 19/6 re-seed).",
   "maps_to_ac": "AC-3",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-003-harness-modes.test.mjs -t \"SHELL08-003 AC-3\""
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The diff threads both seed gates through one mode resolution — no duplicated constants (EXPECTED_SEED derives from the mode at both :780 and :1671 call sites).",
   "maps_to_ac": "AC-1",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-003-harness-modes.test.mjs -t \"SHELL08-003 AC-3\" (the 0/0 restore line IS the observable that both seed gates derive their expectations from one mode source — the duplicated-constants failure mode fails here as the 19/6 restore line)"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "SHELL08-003",
  "commit_sha": "73b1dc7290f6c058a5b24f49f200a8a8c9505f28",
  "done": "The approved tip is my cycle-2 work on branch kb-run-sprint/sprint-08-an-unreachable-device-is-named-not-rendered-as-an-empty-archive/SHELL08-003: I rebased the cycle-1 feature commit (now 5df8516e6, authored by the dead cycle-1 session — I did not write that diff, I rebased and re-proved it) onto today's main tip feb4402bc with zero conflicts, re-ran all three AC verifies green against a run-scoped private Postgres 18 cluster and the real external origin (AC-1 116s: empty 0/0 via --no-documents, full/unset 19/6, bogus exit 2 named; AC-2 82s: exact marker-line matrix for both --no-playwright forms, stdin-close exit 0; AC-3 217s: real full Playwright run, restore 0/0, exit 1 from summary violations), confirmed typecheck and biome clean, and committed the cycle-2 evidence (12 files, .tmp/SHELL08-003/cycle-2/green/) as 73b1dc729 with no source changes; the orchestrator merged it to main as bbc39e2f.",
  "deviations": [],
  "concerns": [
    "The .dev.vars auth binding is pinned to a constant http://127.0.0.1:8788 (scripts/lib/e2e-web/devvars.mjs:74) that does not track the run-scoped E2E_BASE_URL port; runs are green today because better-auth tolerates the mismatch on these flows, but any strictness increase on origin/baseURL checks surfaces first at Gate 6b sign-up.",
    "The harness depends on wrangler-dev's undocumented precedence of .dev.vars over wrangler.jsonc vars to shadow main's new BETTER_AUTH_URL=https://docs.holocrnlib.com (added in 5f9f9319f); if a future cleanup deletes the .dev.vars BETTER_AUTH_ block as redundant with wrangler.jsonc, every local harness boot inherits the https zone URL and Secure cookies break local sign-in.",
    "The lane hard-asserts the empty-archive full run exits 1 from summary violations (packages/web/e2e/sprint-08/shell08-003-harness-modes.test.mjs:590); if SHELL08-004's flow work ever makes suites pass against 0 documents, that assertion flips and needs a deliberate revisit, not a quiet loosening."
  ],
  "findings": [
    "The coordinator's cycle-2 prime suspect did not fire: the harness has provisioned a local BETTER_AUTH_SECRET in run-scoped .dev.vars since SHELL07-005 (scripts/lib/e2e-web/devvars.mjs:68), so da21bb338's fail-closed auth never triggered in any held boot — no base-driven fix was needed.",
    "Empty mode exposed an unplanned coupling: the harness's Gate 7.5 wired oracles all read the seeded /d/share-e2e-* corpus, so the empty world required a named skip of that gate (scripts/lib/e2e-web/harness.mjs:1390), a dependency of seed world on oracle gate that the task file never mentioned.",
    "The lane writes its origin request log to a repo-global path (.tmp/e2e-web/logs/origin-request-log.jsonl, packages/web/e2e/sprint-08/shell08-003-harness-modes.test.mjs:347), so two concurrent lane invocations would interleave JSONL evidence — I ran the three verifies strictly sequentially and the lane does not serialize itself.",
    "The SHELL08-001 shared-memory hazard was a non-event this cycle: 6 of 32 shm segments at start and initdb never failed, so the ipcs/ipcrm reap path was not exercised."
  ],
  "scope_impact": [
    {
      "target": "TASK-SHELL08-004",
      "found": "The flow-driver world it is blocked on now has a one-command held stack: pnpm e2e:web --no-playwright (hold semantics implied), Gate 6b bootstrapped, skip line 'e2e-web: playwright passes skipped by --no-playwright (stack ready; Gate 6b bootstrapped)' printed at scripts/lib/e2e-web/harness.mjs:1459.",
      "change": "Its task file can cite that literal skip line and the --no-playwright alone invocation as the boot contract for flow legs, instead of inventing its own hold mechanism."
    },
    {
      "target": "GATE:sprint-08 empty-world gate step",
      "found": "The empty archive is bootable and honestly verifiable: E2E_SEED_MODE=empty prints (documents=0 document_assets=0) at the boot gate and the Gate-10 restore reports 0/0, with E2E_SEED_MODE=bogus failing fast with exit 2 (scripts/lib/e2e-web/harness.mjs:273-278).",
      "change": "The gate step for flow-2 run A can boot with E2E_SEED_MODE=empty and grep the 0/0 literals, and should treat exit 1 from summary violations as the expected honest outcome of a full empty-world run, not a failure."
    }
  ],
  "feedback": [
    "Every verify command hardcodes cd /Users/justinrich/Projects/holocron (e.g. TASK-SHELL08-003.md:48) while the dispatch contract requires all work in a worktree — write 'cd <worktree root>' or 'repo root of your checkout' so the command is true in both places.",
    "GUARDRAILS lists WRITE-PROHIBITED packages/web/e2e/** at TASK-SHELL08-003.md:166 directly under WRITE-ALLOWED for the new lane at :162 — the blanket ban contradicts the allowed file; phrase it as 'packages/web/e2e/** except the lane above'.",
    "The CODE PATTERN interaction notes rendered as one character per line across ~540 lines (TASK-SHELL08-003.md:183-720) — a template generator bug that cost real reading time and should be fixed upstream.",
    "AC-1's scenario literals (origin on 14112, /tmp/s08-origin.pid) describe the manual fixture recipe while the lane allocates run-scoped ports — state once that port literals are illustrative so implementers do not chase a fixed port."
  ]
}
```
