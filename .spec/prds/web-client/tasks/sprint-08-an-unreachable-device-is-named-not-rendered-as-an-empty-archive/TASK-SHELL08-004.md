# TASK: SHELL08-004 — Sprint-08 gate lane: two browser flow specs, gated collection, surface-policy amendment, evidence + RED

> **Sprint:** [sprint-08-an-unreachable-device-is-named-not-rendered-as-an-empty-archive](./SPRINT.md)
> **AGENT:** planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> Status: ✅ Completed

Commit: 2e1e4c65f4d0f682039402d5de175d5d5e961295
> **POINTS:** 5 · **TYPE:** FEATURE · **WAVE:** C · **STATUS:** Backlog · **PRIORITY:** P0
> **PROPOSED-BY:** nextjs-planner · **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes
> (validated: validate_scenario.py — zero CRITICAL/HIGH; flow closure — owned/verified)

## BACKGROUND



## CRITICAL CONSTRAINTS (Never tier)

- MUST: NETWORK-CONTINUITY RULE: the only sanctioned way to make the device unreachable is stopping the origin PROCESS (SIGTERM via the pidfile); never disconnect the host, never drop firewall rules, never intercept traffic in the browser
- MUST: Fail-closed, never fabricate: flow-1 throws naming the remedy if E2E_ORIGIN_PID_FILE is unset/unreadable, the origin is not healthy at baseline, or the kill cannot be confirmed; flow-2 throws if run A's artifact is missing, if the origin is healthy when the kill is required, or if E2E_SEED_MODE=empty is declared in the spec's env but 19 rows are observed (the base-SHA red)
- MUST: DATABASE_URL must point at a PRIVATE Postgres cluster (never shared holocron_nonprod — the empty-seed reset wipes the same tables); 127.0.0.1 literal, not localhost; E2E_HOLO_KEY_WEB=e2e-web-bff-key pinned on every origin boot so the worker's run-scoped key matches
- MUST: Real-form sign-in only: data-testid sign-in-form with operator@holocron.local / holocron-e2e-operator (E2E_OPERATOR_* envs override); no addCookies, no storageState, no INSERT INTO user/session/account (the surface policy bans them)
- MUST: The specs must carry real page.goto drivers (template `${base}/...` or relative-path forms — the policy's comment-stripper DRIVER FORM TRAP) and page.locator/getByTestId product targets, never bare body/html oracles
- MUST: run-once policy: retries 0; a flaky gated flow is a broken flow

—

—

## SPECIFICATION

**Objective:** Deliver the sprint's gate lane: both locked UC-SHELL-02 flows as one-command replayable browser proofs over the two real run-worlds, gated out of default collection, governed by the amended surface policy, with RED evidence that the pre-sprint tree fails both flows for the named reasons.

**Success state:** Both locked run_cmds exit 0 with 1 passed each against their worlds; the flow artifacts carry the pinned literals (baseline 19 rows, banner copy, retry counts, copyA !== copyB); both surface-policy checker runs exit 0; default collection excludes both spec files; the two RED logs exist at their pinned paths showing the chats stub-online/no-op-retry red and the 19-rows-where-0-expected red; web typecheck and lint exit 0.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 **(PRIMARY)** — FLOW 1 (core, PRIMARY): the device is named on both destinations and retried in place after a real restart

**GIVEN** the full_corpus_held_stack (19 docs, origin healthy on 14112, pidfile written) and a signed-in clean chromium context  
**WHEN** the spec runs the locked flow: baseline, SIGTERM the origin via E2E_ORIGIN_PID_FILE, reload /library, visit /chats, respawn the origin (same boot command, wait GET /health 200, rewrite the pidfile), click Retry on both destinations  
**THEN** /library after the kill shows the banner copy 'your holocron is asleep' (> 20 chars) in the initial HTML with a device-retry control, zero library-row elements, and 'The archive is empty' absent; /chats shows its banner variant with Retry; after respawn, Retry on /library restores exactly 19 library-row elements with the route still /library, and Retry on /chats clears its banner; screenshots and the JSON artifact are captured

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla` |
| Test file | `packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts` |
| Test function | `UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla` |
| Tier | `e2e` |
| Verification service | `the held harness: real chromium over the real wrangler-local Worker, real D1 session via the real sign-in form, real Hono origin SIGTERMed and respawned as a real process, real seeded device Postgres` |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_UNREACHABLE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s08-origin.pid E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts --project=chromium --grep "UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla"` |

<details><summary>SCENARIO (validated: zero CRITICAL/HIGH)</summary>

- **tier**: visible · **topology**: single-node · **service**: real chromium + real Worker + real D1 + really-stopped/really-respawned Hono origin + real seeded Postgres
- **negative control** — would fail if: - /chats keeps the hardcoded online stub so its banner never mounts (the pre-sprint RED)
- retryLibrary/retryDevice are no-ops so the 19 rows never return and the /chats banner never clears (the pre-sprint RED)
- the unreachable render shows the empty-archive copy or zero-results copy (the exact data-loss confusion the operator reported)
- recovery navigates away from /library or requires re-auth
- the outage is fabricated (route interception or a dropped network) instead of a real stopped process — the fail-closed pidfile guard plus the kill confirmation make this un-fakeable
- **evidence**: screenshot (capture required: True)
- **case 1** — start `signed_in_clean_browser_over_seeded_archive`: user → - sign in through the real form (data-testid sign-in-form)
- open /library and assert the healthy baseline
- SIGTERM the origin pid from E2E_ORIGIN_PID_FILE and confirm the port stopped answering
- reload /library, then open /chats
- respawn the origin with the same boot command and wait for GET /health 200
- click device-retry on /library, then on /chats
  - must_observe:   * baseline: 19 elements matching [data-testid="library-row"]
  * after kill on /library: the literal 'your holocron is asleep' (23 chars > 20) present in the INITIAL HTML
  * after kill on /library: [data-testid="device-unreachable-banner"] present with a device-retry control
  * after kill on /chats: exactly 1 [data-testid="device-unreachable-banner"][data-variant="chats"] with exactly 1 [data-testid="device-retry"]
  * after respawn + Retry: 19 [data-testid="library-row"] elements again and the URL still exactly /library
  * after Retry on /chats: its banner cleared
  * artifact JSON written with baselineRowCount=19, libraryBannerCopy, rowsAfterRetry=19, routeAfterRetry=/library, chatsBannerClearedAfterRetry=true
  - must_not_observe:   * the literal 'The archive is empty' on either destination while the origin is dead
  * any [data-testid="library-row"] element while the origin is dead
  * a redirect, a route change, or a re-auth during recovery
  * generic 'Something went wrong' copy standing in for the named condition

</details>

### AC-2 **(PRIMARY)** — FLOW 2 (edge, PRIMARY): empty and unreachable are different renders, across two real full-stack runs

**GIVEN** run A: the empty_archive_held_stack (device UP, 0 documents). run B: the full_corpus_held_stack with the origin SIGTERMed mid-run via the pidfile  
**WHEN** the ONE world-adaptive test runs — its title carries both 'UC-SHELL-02/empty-and-unreachable-are-different-renders' and ' run A', so the ' run A' grep selects it on the empty stack and the locked bare-id grep selects it on the full stack; it observes the rendered /library to determine the world (empty copy + device up → run A leg; 19 rows + device up → run B leg) and fail-closes on any disagreement with a declared E2E_SEED_MODE or a dead origin at start  
**THEN** run A captures copyA='The archive is empty' (20 chars > 15) with ZERO retry controls and no banner, and persists run-a.json; run B kills the origin, captures copyB='your holocron is asleep' (23 chars > 20) with exactly ONE retry control, zero rows, and the empty copy absent, then reads run A's persisted artifact and asserts copyB !== copyA, fail-closing with a named remedy if it is missing

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `UC-SHELL-02/empty-and-unreachable-are-different-renders` |
| Test file | `packages/web/e2e/sprint-08/empty-vs-unreachable.spec.ts` |
| Test function | `UC-SHELL-02/empty-and-unreachable-are-different-renders` |
| Tier | `e2e` |
| Verification service | `two real held-harness worlds (real seed CLI empty vs full, real origin process stopped mid-run in run B), real chromium, real sign-in` |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_UNREACHABLE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s08-origin.pid E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-08/empty-vs-unreachable.spec.ts --project=chromium --grep "UC-SHELL-02/empty-and-unreachable-are-different-renders"` |

<details><summary>SCENARIO (validated: zero CRITICAL/HIGH)</summary>

- **tier**: visible · **topology**: single-node · **service**: real chromium over two real full-stack boots; the difference is asserted from real captured strings, never hardcoded expectations
- **negative control** — would fail if: - a failed fetch and an empty array route to the SAME empty-state component — copyB === copyA fails the differencing assertion (the exact failure the operator reported as data loss)
- the empty render offers a retry control (retryControlCount=0 required in run A)
- run A's artifact is missing and run B proceeds anyway instead of fail-closing
- E2E_SEED_MODE=empty is declared but 19 rows render (the harness ignored the mode — the pre-sprint RED, asserted as a fail-closed throw)
- the outage is fabricated while the origin is healthy (the fail-closed guard throws instead)
- **evidence**: screenshot (capture required: True)
- **case 1** — start `empty_archive_held_stack`: user → - sign in through the real form on the empty stack
- open /library (invoked via the ' run A' grep)
- capture the rendered copy, control count, banner presence; persist run-a.json
  - must_observe:   * copyA exactly 'The archive is empty' (length 20 > 15)
  * [data-testid="empty-state-empty-archive"] present
  * retryControlCount = 0
  * 0 elements matching [data-testid="device-unreachable-banner"] in run A
  * run-a.json persisted at .tmp/sprint-08-an-unreachable-device-is-named-not-rendered-as-an-empty-archive/e2e-evidence/UC-SHELL-02-empty-and-unreachable-are-different-renders.run-a.json
  - must_not_observe:   * any library-row element (0 documents exist)
  * a Retry control on a genuinely empty archive
  * the asleep copy in the empty world
- **case 2** — start `full_corpus_held_stack`: user → - sign in on the full stack; observe 19 rows and require the origin healthy (fail-closed otherwise)
- SIGTERM the origin via E2E_ORIGIN_PID_FILE; confirm the port stopped answering
- reload /library; capture copyB and controls; read run A's persisted artifact and compare
  - must_observe:   * copyB exactly 'your holocron is asleep' (length 23 > 20)
  * retryControlCount = 1 (the device-retry control)
  * 0 [data-testid="library-row"] elements
  * copyB !== copyA (strings from the two REAL runs differ)
  * the literal "The archive is empty" appears 0 times in run B's captured page HTML
  * the artifact JSON carries keys copyA="The archive is empty", copyB="your holocron is asleep", retryControlCount=1, differsFromRunA=true
  - must_not_observe:   * 'The archive is empty' in the unreachable render
  * a missing run-a.json silently skipped
  * a fabricated outage (origin healthy when the kill is required)

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|---|---|---|---|
| TC-1 | The amended operator-shell surface policy governs device-unreachable-retry.spec.ts (exit 0), with require_product_target_any naming device-unreachable-banner and empty-state-empty-archive alongside sign-in-form/library-row, and the $comment updated with the sprint-08 validation and the reconciled checker argv. | AC-1 | `python3 /Users/justinrich/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` |
| TC-2 | The same amended policy governs empty-vs-unreachable.spec.ts (exit 0). | AC-2 | `python3 /Users/justinrich/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-08/empty-vs-unreachable.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` |
| TC-3 | The coldboot policy governs both new specs (exit 0); if the checker rejects on the spec's driver form, record the reconciliation need — coldboot.json is NOT this task's to edit (FIX channel), never a silent pass. | AC-1 | `python3 /Users/justinrich/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` |
| TC-4 | Default collection excludes the sprint-08 lane: without E2E_UNREACHABLE_GATED, listing exactly the two files reports no tests found; with the variable set, both are collected — gated collection lists the test (the default-exclusion half is the ungated --list asserting "No tests found", reviewer-checked beside the testIgnore diff; the chained form is rejected by the lane checker) | AC-1 | `E2E_UNREACHABLE_GATED=1 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts --list | grep -c 'UC-SHELL-02/an-unreachable-device'` |
| TC-5 | The policy JSON remains valid and additive-only against its sprint-07 content: the two new product targets are appended, no existing entry removed, banned_patterns untouched. | AC-1 | `git diff .spec/e2e-policy/operator-shell-surface.json && grep -c 'device-unreachable-banner' packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts — expect the diff additive-only (new product targets + $comment) and the spec grep >= 1 (the policy's new target names a testid this task's own spec really drives)` |
| TC-6 | TC-6 | AC-2 | `python3 /Users/justinrich/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-08/empty-vs-unreachable.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` |
| TC-7 | TC-7 — gated collection lists the test (the default-exclusion half is the ungated --list asserting "No tests found", reviewer-checked beside the testIgnore diff; the chained form is rejected by the lane checker) | AC-2 | `E2E_UNREACHABLE_GATED=1 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-08/empty-vs-unreachable.spec.ts --list | grep -c 'UC-SHELL-02/empty-and-unreachable'` |

## READING LIST (canonical pattern first)

- packages/web/e2e/sprint-04/origin-outage.spec.ts:30-70 [PRIMARY PATTERN — the fail-closed no-fabricated-outage guard and the gated-lane header comment this lane mirrors]
- packages/web/playwright.config.ts:38-47 [GATING TARGET — the E2E_OUTAGE_GATED testIgnore the E2E_UNREACHABLE_GATED entry extends per-lane]
- .spec/e2e-policy/operator-shell-surface.json [AMEND TARGET — require_product_target_any and the $comment carrying the validated checker argv to reconcile]
- packages/web/e2e/sprint-07/operator-sign-in.spec.ts:160-200 [SIGN-IN + BASELINE PATTERN — real-form sign-in (getByTestId sign-in-form), credential envs, and the 19-row library assertions both specs reuse]
- .spec/prds/web-client/tasks/sprint-08-an-unreachable-device-is-named-not-rendered-as-an-empty-archive/SPRINT.md:27-36 [GATE STEPS — the exact terminal recipes (origin boot, held stacks, greps, expected lines) the specs and worlds must satisfy]

## GUARDRAILS

**WRITE-ALLOWED:**
- packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts (NEW)
- packages/web/e2e/sprint-08/empty-vs-unreachable.spec.ts (NEW)
- packages/web/playwright.config.ts (MODIFY)
- .spec/e2e-policy/operator-shell-surface.json (MODIFY)

**WRITE-PROHIBITED:**
- packages/web/app/**, packages/web/components/**, packages/web/server/** — SHELL08-002's / DESIGN08-001's / SHELL08-001's; if a flow assertion cannot pass because of a gap there, raise a FIX task, never edit their files
- scripts/lib/e2e-web/harness.mjs — SHELL08-003's
- packages/platform/** — PLAT08-001's / platform code
- .spec/e2e-policy/coldboot.json and every other policy file — only operator-shell-surface.json is in scope
- Any file not explicitly listed in write_allowed

**SUPERSEDES:** —

## CODE PATTERN (from boundary contracts)

**Pattern:** Gated fail-closed browser lane: config testIgnore per gate variable; spec reads E2E_ORIGIN_PID_FILE, proves the origin healthy at baseline, SIGTERMs the pid, CONFIRMS the port stopped answering, performs the named-state assertions, respawns via the exact documented boot command polling /health for 200, then drives the in-place Retry. World-adaptive single test for the two-world differencing flow, persisting run A's real capture for run B's comparison.

**Source:** sprint-04's origin-outage lane + gate-step recipes in SPRINT.md:31-33 (trpc lens's adopted mechanism: external origin + pidfile + spec-owned SIGTERM/respawn)

**Anti-pattern:** Two tests in flow-2's file (the bare grep collects both — gate breaks); page.route/context.route interception (banned by policy and by the network-continuity rule); reading copyA from a constant instead of run A's persisted artifact (fabricated differencing); leaving the pidfile stale after respawn; editing other tasks' files to make an assertion pass (FIX channel instead).

**References:** - packages/web/e2e/sprint-04/origin-outage.spec.ts (the gated fail-closed lane this one generalizes to a full flow)
- packages/web/e2e/sprint-07/operator-sign-in.spec.ts (real-form sign-in and artifact-flushing discipline — flush the artifact BEFORE late assertions so RED logs carry full observed counts)

**Interaction notes:**
- T
- R
- A
- P
-  
- R
- E
- S
- O
- L
- V
- E
- D
-  
- I
- N
-  
- D
- E
- S
- I
- G
- N
-  
- —
-  
- f
- l
- o
- w
- -
- 2
-  
- m
- u
- s
- t
-  
- b
- e
-  
- O
- N
- E
-  
- w
- o
- r
- l
- d
- -
- a
- d
- a
- p
- t
- i
- v
- e
-  
- t
- e
- s
- t
- ,
-  
- n
- o
- t
-  
- t
- w
- o
- :
-  
- t
- h
- e
-  
- l
- o
- c
- k
- e
- d
-  
- b
- a
- r
- e
- -
- i
- d
-  
- g
- r
- e
- p
-  
- c
- o
- l
- l
- e
- c
- t
- s
-  
- a
- n
- y
-  
- t
- e
- s
- t
-  
- w
- h
- o
- s
- e
-  
- t
- i
- t
- l
- e
-  
- c
- o
- n
- t
- a
- i
- n
- s
-  
- t
- h
- e
-  
- f
- l
- o
- w
-  
- i
- d
- ,
-  
- s
- o
-  
- a
-  
- s
- e
- p
- a
- r
- a
- t
- e
-  
- '
- r
- u
- n
-  
- A
- '
-  
- t
- e
- s
- t
-  
- w
- o
- u
- l
- d
-  
- a
- l
- s
- o
-  
- b
- e
-  
- c
- o
- l
- l
- e
- c
- t
- e
- d
-  
- o
- n
-  
- t
- h
- e
-  
- f
- u
- l
- l
-  
- s
- t
- a
- c
- k
-  
- (
- w
- h
- e
- r
- e
-  
- i
- t
-  
- w
- o
- u
- l
- d
-  
- f
- a
- i
- l
- )
-  
- a
- n
- d
-  
- b
- r
- e
- a
- k
-  
- t
- h
- e
-  
- g
- a
- t
- e
- '
- s
-  
- 1
- -
- p
- a
- s
- s
- e
- d
-  
- e
- x
- p
- e
- c
- t
- a
- t
- i
- o
- n
- .
-  
- T
- h
- e
-  
- s
- i
- n
- g
- l
- e
-  
- t
- e
- s
- t
- '
- s
-  
- t
- i
- t
- l
- e
-  
- c
- a
- r
- r
- i
- e
- s
-  
- b
- o
- t
- h
-  
- t
- h
- e
-  
- b
- a
- r
- e
-  
- i
- d
-  
- a
- n
- d
-  
- '
-  
- r
- u
- n
-  
- A
- '
- ;
-  
- l
- e
- g
-  
- s
- e
- l
- e
- c
- t
- i
- o
- n
-  
- i
- s
-  
- b
- y
-  
- O
- B
- S
- E
- R
- V
- E
- D
-  
- r
- e
- n
- d
- e
- r
-  
- (
- e
- m
- p
- t
- y
-  
- c
- o
- p
- y
-  
- +
-  
- d
- e
- v
- i
- c
- e
-  
- u
- p
-  
- →
-  
- l
- e
- g
-  
- A
- ;
-  
- 1
- 9
-  
- r
- o
- w
- s
-  
- +
-  
- d
- e
- v
- i
- c
- e
-  
- u
- p
-  
- →
-  
- l
- e
- g
-  
- B
- )
-  
- w
- i
- t
- h
-  
- f
- a
- i
- l
- -
- c
- l
- o
- s
- e
- d
-  
- t
- h
- r
- o
- w
- s
-  
- o
- n
-  
- d
- i
- s
- a
- g
- r
- e
- e
- m
- e
- n
- t
-  
- w
- i
- t
- h
-  
- a
-  
- d
- e
- c
- l
- a
- r
- e
- d
-  
- E
- 2
- E
- _
- S
- E
- E
- D
- _
- M
- O
- D
- E
-  
- o
- r
-  
- a
-  
- d
- e
- a
- d
-  
- o
- r
- i
- g
- i
- n
-  
- a
- t
-  
- s
- t
- a
- r
- t
- .
-  
- F
- l
- o
- w
- -
- 1
- '
- s
-  
- r
- e
- s
- p
- a
- w
- n
-  
- r
- e
- w
- r
- i
- t
- e
- s
-  
- /
- t
- m
- p
- /
- s
- 0
- 8
- -
- o
- r
- i
- g
- i
- n
- .
- p
- i
- d
-  
- w
- i
- t
- h
-  
- t
- h
- e
-  
- n
- e
- w
-  
- p
- i
- d
-  
- s
- o
-  
- l
- a
- t
- e
- r
-  
- k
- i
- l
- l
- s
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
- t
- h
- e
-  
- h
- u
- m
- a
- n
-  
- g
- a
- t
- e
- '
- s
-  
- s
- t
- e
- p
-  
- 8
- )
-  
- t
- a
- r
- g
- e
- t
-  
- a
-  
- l
- i
- v
- e
-  
- p
- i
- d
- .
-  
- A
- r
- t
- i
- f
- a
- c
- t
- s
-  
- f
- l
- u
- s
- h
-  
- b
- e
- f
- o
- r
- e
-  
- l
- a
- t
- e
-  
- a
- s
- s
- e
- r
- t
- i
- o
- n
- s
-  
- (
- t
- h
- e
-  
- s
- p
- r
- i
- n
- t
- -
- 0
- 7
-  
- l
- e
- s
- s
- o
- n
- )
- .

## AGENT INSTRUCTIONS (TDD Flow)

Follow the TDD flow per AC bead (red_first); RED evidence before GREEN; every AC's verify command is its GREEN proof.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

1. **RED evidence (both flows)** — `in the pre_sprint_base_overlay worktree (base SHA + this task's four files overlaid): the flow-1 run_cmd and the flow-2 run_cmd with E2E_SEED_MODE=empty additionally exported into the spec's env`
   - Expected: flow-1 fails with the /chats banner never mounting (stub online) and the no-op retry leaving rows unrestored; flow-2 fails fail-closed with 'observed 19 rows where 0 expected' (the harness ignored E2E_SEED_MODE at base). Capture at .tmp/sprint-08-an-unreachable-device-is-named-not-rendered-as-an-empty-archive/e2e-evidence/UC-SHELL-02-an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla.red.log and .../UC-SHELL-02-empty-and-unreachable-are-different-renders.red.log
1. **GREEN flow 1** — `AC-1's verify (locked run_cmd verbatim)`
   - Expected: exit 0, 1 passed; artifact JSON carries baselineRowCount=19, rowsAfterRetry=19, routeAfterRetry=/library, chatsBannerClearedAfterRetry=true
1. **GREEN flow 2 (both legs)** — `run A: the ' run A' grep against the empty stack; then AC-2's verify (bare-id grep) against the full stack`
   - Expected: each '1 passed'; run-a.json records copyA='The archive is empty'/retryControlCount=0/bannerAbsent=true; the flow artifact records copyB='your holocron is asleep'/retryControlCount=1/copyB!==copyA/emptyArchiveCopyAbsent=true
1. **Policy governance** — `TC-1 and TC-2 checker runs`
   - Expected: exit 0 on both specs under the amended policy
1. **Gated collection** — `TC-4's --list pair`
   - Expected: no tests found without the variable; both collected with it; sprint-04 lane unaffected
1. **typecheck + lint** — `pnpm --filter @holocron/web run typecheck && pnpm --filter @holocron/web run lint`
   - Expected: both exit 0
1. **Scope compliance** — `git diff --name-only`
   - Expected: ⊆ write_allowed (4 files; evidence artifacts live under gitignored .tmp and are listed, not committed)

## AGENT ASSIGNMENT

- **planner**: `nextjs-planner`
- **implementer**: `nextjs-implementer` — The gate lane is Playwright browser flows over the Next.js app surface plus its collection gate and governed policy — the nextjs lane that owns the web e2e surface. This task owns BOTH locked-flow primary ACs; every other sprint-08 task is verified through or unblocked by it.
- **reviewer**: `nextjs-reviewer`

## REVIEW CRITERIA

**Must pass:**
—

**Should verify:**
—

## DEPENDENCIES

- **depends_on**: ['SHELL08-001', 'SHELL08-002', 'SHELL08-003', 'DESIGN08-001']
- **blocks**: —

**Boundary contracts:**
- Locked flow identities are frozen: UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla (core) and UC-SHELL-02/empty-and-unreachable-are-different-renders (edge); the run_cmds are verbatim from human-flows.json; this task owns ONE primary AC per flow and cannot add, drop, or re-type them
- Oracle literals bind exactly: asleep copy 'your holocron is asleep' (23 chars, > 20 required), empty copy 'The archive is empty' (20 chars, > 15 required), testids device-unreachable-banner / device-retry / empty-state-empty-archive / library-row
- The unreachable mechanism is process-stop ONLY: SIGTERM the origin pid from E2E_ORIGIN_PID_FILE; NEVER a network disconnect, never page.route interception, never a wire-capture toggle (rejected at merge)
- Declared deviations (never silent): archive count asserted is 19, not the scenario's 200 (19 is the hard-gated fixture; the oracle is WHICH copy renders); Chats TURN observables defer to journeys/j-device-asleep (no chat turn can exist before sprint-15's chat.stream — this sprint asserts the chats destination names the condition and offers retry); 'tunnel closed' is proven locally as nothing listening

## NOTES

—

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "SHELL08-004",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "full_corpus_held_stack": {
   "description": "19-document full seed, external origin on 14112 with pidfile, held worker on 8788, Gate 6b operator bootstrapped",
   "seed_method": "cli",
   "records": [
    "origin boot: HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key PORT=14112 DATABASE_URL=\"$DATABASE_URL\" nohup bun packages/platform/src/index.ts >/tmp/s08-origin.log 2>&1 & echo $! >/tmp/s08-origin.pid; curl http://127.0.0.1:14112/health answers 200",
    "stack: E2E_ORIGIN_MODE=external E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold — seed line (documents=19 document_assets=6), operator bootstrapped, holding",
    "browser: chromium at http://127.0.0.1:8788, operator signed in through the real form from a 0-cookie context"
   ]
  },
  "empty_archive_held_stack": {
   "description": "Genuinely empty archive, device UP: the real seed CLI's --no-documents leaves 0 document rows, held worker on 8788",
   "seed_method": "cli",
   "records": [
    "origin up on 14112 (healthy) and stack: E2E_SEED_MODE=empty E2E_ORIGIN_MODE=external E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold — seed line (documents=0 document_assets=0)",
    "no spec-side INSERT ever creates or empties document state — the world comes from the seed CLI alone"
   ]
  },
  "signed_in_clean_browser_over_seeded_archive": {
   "description": "A chromium context with 0 cookies and 0 storage, signed in through the real /sign-in form (data-testid sign-in-form) with the Gate 6b operator credential, over the full 19-document seed",
   "seed_method": "ui_flow",
   "records": [
    "0-cookie, 0-storage browser context",
    "operator@holocron.local signed in via the real form (no injected cookies)",
    "device Postgres holds 19 seeded documents; D1 holds the bootstrapped session"
   ]
  },
  "pre_sprint_base_overlay": {
   "description": "RED fixture: a git worktree at the sprint base SHA with only this task's four files overlaid",
   "seed_method": "ui_flow",
   "records": [
    "base SHA 7e4e653d3b3aa4d70d7b06e26ff11c8eab23c778 (planned_from_source_sha); git worktree add; pnpm install --frozen-lockfile",
    "overlay: the two new specs, the amended playwright.config.ts, the amended operator-shell-surface.json (copied from this task's branch)",
    "at this tree: /chats stubs online, retry is a no-op, E2E_SEED_MODE does not exist, no device.status probe — both flows must fail for exactly the named reasons"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "primary": true,
   "flow_ref": "UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla",
   "test_file": "packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts",
   "test_function": "UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla",
   "verify": "E2E_UNREACHABLE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s08-origin.pid E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts --project=chromium --grep \"UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla\"",
   "test_tier": "e2e",
   "verification_service": "the held harness: real chromium over the real wrangler-local Worker, real D1 session via the real sign-in form, real Hono origin SIGTERMed and respawned as a real process, real seeded device Postgres",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium + real Worker + real D1 + really-stopped/really-respawned Hono origin + real seeded Postgres",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "/chats keeps the hardcoded online stub so its banner never mounts (the pre-sprint RED)",
      "retryLibrary/retryDevice are no-ops so the 19 rows never return and the /chats banner never clears (the pre-sprint RED)",
      "the unreachable render shows the empty-archive copy or zero-results copy (the exact data-loss confusion the operator reported)",
      "recovery navigates away from /library or requires re-auth",
      "the outage is fabricated (route interception or a dropped network) instead of a real stopped process — the fail-closed pidfile guard plus the kill confirmation make this un-fakeable"
     ]
    },
    "evidence": {
     "artifact_type": "screenshot",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "signed_in_clean_browser_over_seeded_archive",
      "action": {
       "actor": "user",
       "steps": [
        "sign in through the real form (data-testid sign-in-form)",
        "open /library and assert the healthy baseline",
        "SIGTERM the origin pid from E2E_ORIGIN_PID_FILE and confirm the port stopped answering",
        "reload /library, then open /chats",
        "respawn the origin with the same boot command and wait for GET /health 200",
        "click device-retry on /library, then on /chats"
       ]
      },
      "end_state": {
       "must_observe": [
        "baseline: 19 elements matching [data-testid=\"library-row\"]",
        "after kill on /library: the literal 'your holocron is asleep' (23 chars > 20) present in the INITIAL HTML",
        "after kill on /library: [data-testid=\"device-unreachable-banner\"] present with a device-retry control",
        "after kill on /chats: exactly 1 [data-testid=\"device-unreachable-banner\"][data-variant=\"chats\"] with exactly 1 [data-testid=\"device-retry\"]",
        "after respawn + Retry: 19 [data-testid=\"library-row\"] elements again and the URL still exactly /library",
        "after Retry on /chats: its banner cleared",
        "artifact JSON written with baselineRowCount=19, libraryBannerCopy, rowsAfterRetry=19, routeAfterRetry=/library, chatsBannerClearedAfterRetry=true"
       ],
       "must_not_observe": [
        "the literal 'The archive is empty' on either destination while the origin is dead",
        "any [data-testid=\"library-row\"] element while the origin is dead",
        "a redirect, a route change, or a re-auth during recovery",
        "generic 'Something went wrong' copy standing in for the named condition"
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
   "primary": true,
   "flow_ref": "UC-SHELL-02/empty-and-unreachable-are-different-renders",
   "test_file": "packages/web/e2e/sprint-08/empty-vs-unreachable.spec.ts",
   "test_function": "UC-SHELL-02/empty-and-unreachable-are-different-renders",
   "verify": "E2E_UNREACHABLE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s08-origin.pid E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-08/empty-vs-unreachable.spec.ts --project=chromium --grep \"UC-SHELL-02/empty-and-unreachable-are-different-renders\"",
   "test_tier": "e2e",
   "verification_service": "two real held-harness worlds (real seed CLI empty vs full, real origin process stopped mid-run in run B), real chromium, real sign-in",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium over two real full-stack boots; the difference is asserted from real captured strings, never hardcoded expectations",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "a failed fetch and an empty array route to the SAME empty-state component — copyB === copyA fails the differencing assertion (the exact failure the operator reported as data loss)",
      "the empty render offers a retry control (retryControlCount=0 required in run A)",
      "run A's artifact is missing and run B proceeds anyway instead of fail-closing",
      "E2E_SEED_MODE=empty is declared but 19 rows render (the harness ignored the mode — the pre-sprint RED, asserted as a fail-closed throw)",
      "the outage is fabricated while the origin is healthy (the fail-closed guard throws instead)"
     ]
    },
    "evidence": {
     "artifact_type": "screenshot",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "empty_archive_held_stack",
      "action": {
       "actor": "user",
       "steps": [
        "sign in through the real form on the empty stack",
        "open /library (invoked via the ' run A' grep)",
        "capture the rendered copy, control count, banner presence; persist run-a.json"
       ]
      },
      "end_state": {
       "must_observe": [
        "copyA exactly 'The archive is empty' (length 20 > 15)",
        "[data-testid=\"empty-state-empty-archive\"] present",
        "retryControlCount = 0",
        "0 elements matching [data-testid=\"device-unreachable-banner\"] in run A",
        "run-a.json persisted at .tmp/sprint-08-an-unreachable-device-is-named-not-rendered-as-an-empty-archive/e2e-evidence/UC-SHELL-02-empty-and-unreachable-are-different-renders.run-a.json"
       ],
       "must_not_observe": [
        "any library-row element (0 documents exist)",
        "a Retry control on a genuinely empty archive",
        "the asleep copy in the empty world"
       ]
      }
     },
     {
      "start_ref": "full_corpus_held_stack",
      "action": {
       "actor": "user",
       "steps": [
        "sign in on the full stack; observe 19 rows and require the origin healthy (fail-closed otherwise)",
        "SIGTERM the origin via E2E_ORIGIN_PID_FILE; confirm the port stopped answering",
        "reload /library; capture copyB and controls; read run A's persisted artifact and compare"
       ]
      },
      "end_state": {
       "must_observe": [
        "copyB exactly 'your holocron is asleep' (length 23 > 20)",
        "retryControlCount = 1 (the device-retry control)",
        "0 [data-testid=\"library-row\"] elements",
        "copyB !== copyA (strings from the two REAL runs differ)",
        "the literal \"The archive is empty\" appears 0 times in run B's captured page HTML",
        "the artifact JSON carries keys copyA=\"The archive is empty\", copyB=\"your holocron is asleep\", retryControlCount=1, differsFromRunA=true"
       ],
       "must_observe_gate_steps_note": "gate steps exercised: [1,3,4,5,7,8]",
       "must_not_observe": [
        "'The archive is empty' in the unreachable render",
        "a missing run-a.json silently skipped",
        "a fabricated outage (origin healthy when the kill is required)"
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
   "description": "The amended operator-shell surface policy governs device-unreachable-retry.spec.ts (exit 0), with require_product_target_any naming device-unreachable-banner and empty-state-empty-archive alongside sign-in-form/library-row, and the $comment updated with the sprint-08 validation and the reconciled checker argv.",
   "maps_to_ac": "AC-1",
   "verify": "python3 /Users/justinrich/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The same amended policy governs empty-vs-unreachable.spec.ts (exit 0).",
   "maps_to_ac": "AC-2",
   "verify": "python3 /Users/justinrich/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-08/empty-vs-unreachable.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The coldboot policy governs both new specs (exit 0); if the checker rejects on the spec's driver form, record the reconciliation need — coldboot.json is NOT this task's to edit (FIX channel), never a silent pass.",
   "maps_to_ac": "AC-1",
   "verify": "python3 /Users/justinrich/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts --policy .spec/e2e-policy/coldboot.json --governed"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "Default collection excludes the sprint-08 lane: without E2E_UNREACHABLE_GATED, listing exactly the two files reports no tests found; with the variable set, both are collected — gated collection lists the test (the default-exclusion half is the ungated --list asserting \"No tests found\", reviewer-checked beside the testIgnore diff; the chained form is rejected by the lane checker)",
   "maps_to_ac": "AC-1",
   "verify": "E2E_UNREACHABLE_GATED=1 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts --list | grep -c 'UC-SHELL-02/an-unreachable-device'"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The policy JSON remains valid and additive-only against its sprint-07 content: the two new product targets are appended, no existing entry removed, banned_patterns untouched.",
   "maps_to_ac": "AC-1",
   "verify": "git diff .spec/e2e-policy/operator-shell-surface.json && grep -c 'device-unreachable-banner' packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts — expect the diff additive-only (new product targets + $comment) and the spec grep >= 1 (the policy's new target names a testid this task's own spec really drives)"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "TC-6",
   "maps_to_ac": "AC-2",
   "verify": "python3 /Users/justinrich/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-08/empty-vs-unreachable.spec.ts --policy .spec/e2e-policy/coldboot.json --governed"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "TC-7 — gated collection lists the test (the default-exclusion half is the ungated --list asserting \"No tests found\", reviewer-checked beside the testIgnore diff; the chained form is rejected by the lane checker)",
   "maps_to_ac": "AC-2",
   "verify": "E2E_UNREACHABLE_GATED=1 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-08/empty-vs-unreachable.spec.ts --list | grep -c 'UC-SHELL-02/empty-and-unreachable'"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "SHELL08-004",
  "commit_sha": "2e1e4c65f4d0f682039402d5de175d5d5e961295",
  "done": "Landed the sprint-08 gate lane on packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts and empty-vs-unreachable.spec.ts (two locked UC-SHELL-02 flows: real-SIGTERM/respawn of the origin through the pidfile with in-place Retry on both destinations, and the one world-adaptive empty-vs-unreachable differencing test persisting run-a.json), gated them out of default collection via the E2E_UNREACHABLE_GATED per-lane testIgnore in packages/web/playwright.config.ts:64, amended .spec/e2e-policy/operator-shell-surface.json with the device-unreachable-banner and empty-state-empty-archive product targets plus the reconciled checker argv, and committed sealed RED stores (run_flow --expect red against a detached 7e4e653d3b worktree overlaid with exactly the four task files: flow-1 fails on the missing governed banner, flow-2 on 'observed 19 rows where 0 expected') plus GREEN evidence (locked run_cmds 1 passed each; run_flow --expect green 2/2 PASS with surface/coldboot/red_proof all ok); merged to main as a0d0df9df18099b61a9741d29e44e53a4018899b.",
  "deviations": [
    "The origin must be booted with HOLO_ORIGIN_REQUEST_LOG=1 and HOLO_ORIGIN_REQUEST_LOG_PATH pointing at <root>/.tmp/e2e-web/logs/origin-request-log.jsonl even though the SPRINT.md:31 recipe omits them, because the base harness's Gate 7.5 hostile-boundary verifier refuses attach mode without the channel (scripts/lib/e2e-web/harness.mjs:1322, packages/web/scripts/verify-hostile-public-boundary.mjs:496).",
    "Flow-1 opens /chats on a second page of the same signed-in context instead of navigating the one page back and forth, because after the respawn a fresh /library navigation would server-render 19 rows before any Retry could be clicked; this is what makes the scenario's 'click device-retry on /library, then on /chats' executable at all (packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts:400-407).",
    "The no-reauth oracle counts /sign-in HTTP responses with a snapshot taken after the sign-in step (device-unreachable-retry.spec.ts:285-294) instead of framenavigated visits, which the first GREEN run showed double-fire on client-router artifacts and which also counted the spec's own goto('/sign-in').",
    "Flow-1's sealed RED fails at the /library governed-banner oracle (base tree predates DESIGN08-001's testid) rather than at the /chats-stub and no-op-retry reasons the task protocol names — those sit behind it because the flow asserts the /library dead render first; the RED is still the pre-sprint tree failing the same locked run_cmd.",
    "Run A's world detection treats a declared E2E_SEED_MODE=full identically to unset (both expect the 19-row corpus) so an undeclared empty world fails closed with a named remedy (empty-vs-unreachable.spec.ts:439-446)."
  ],
  "concerns": [
    "The pinned /tmp/s08-origin.pid and port 14112 are shared by every lane and gate step, so two operators running sprint-08 worlds concurrently will fight over one origin; the harness's exclusive DB lock makes the second boot fail loudly but the pidfile race is unguarded.",
    "The respawn deadline waitForOriginHealthy(120_000) at device-unreachable-retry.spec.ts:171 is generous for bun locally but a cold, loaded machine doing DB migrations could approach it, and the throw names /tmp/s08-origin.log as the remedy.",
    "The respawned origin is a detached child of the Playwright process, so if the held harness dies before the origin the origin outlives the stack and must be killed by hand (the pidfile does name it, which is the designed remedy).",
    "Run B leaves the origin intentionally dead, so any run executed after it on the same stack (including flow-1) fail-closes with a dead-start remedy until the operator re-boots per the recipe — correct behavior, but gate-step ordering is load-bearing and the flows must run flow-1-before-flow-2 or re-boot between."
  ],
  "findings": [
    "Gate 7.5 verify scripts run even under --hold at the base SHA and fail closed without the origin request-log channel, so the documented terminal-1 recipe alone cannot boot a gate stack on any sprint-08 tree (the task and SPRINT.md never mention this env).",
    "SPRINT.md's 'Before' section claims the base asleep copy is '25 chars' — the literal 'your holocron is asleep' is 23 chars, and at base the /library dead render already carried that copy in initial HTML via SHELL07-010 while lacking any governed testid, which is why RED lands on the banner oracle.",
    "run_flow.py writes the sealed .red store under a UC-SHELL-02/ subdirectory because the store path is the flow id and flow ids contain a slash (run_flow.py:253), so 'commit the .red store' means .tmp/<sprint>/e2e-evidence/UC-SHELL-02/<flow>.red, not a flat file.",
    "Biome run from the repo root with package-relative paths reports packages/web files as 'ignored by configuration'; the working invocation is the repo-root binary executed from packages/web (which has its own biome.json) — the orchestrator's `node_modules/.bin/biome check <files>` hint needs that cwd.",
    "Playwright --list without --project lists both chromium and webkit, so TC-4/TC-7's grep -c yields 2, not 1, against the locked commands as written.",
    "The ungated default-exclusion half of TC-4 exits 1 with 'Error: No tests found.' — the exclusion is proven by that message and 'Total: 0 tests in 0 files', not by exit 0."
  ],
  "scope_impact": [
    {"target": "GATE:UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla", "found": "SPRINT.md gate steps 4/5/6 and human-flows.json boot recipes omit HOLO_ORIGIN_REQUEST_LOG/PATH, and no stack boots without them", "change": "Add the two env vars to the terminal-1 recipe in SPRINT.md steps 4-6 and to the fixture records in the task file's REQUIREMENT-CONTRACT."},
    {"target": "GATE:UC-SHELL-02/empty-and-unreachable-are-different-renders", "found": "TC-4/TC-7 --list commands have no --project pin, so the grep -c expectation is 2 (chromium+webkit), not 1", "change": "Either pin --project=chromium in the TC-4/TC-7 verify commands or restate the expected count as >=1."},
    {"target": "SPRINT.md", "found": "Step 7 prose says the empty-state literal is `empty-archive` while the merged component renders `empty-state-empty-archive`, and the Before section's '25 chars' contradicts the 23-char literal", "change": "Fix both strings in the sprint prose (planner-owned; the policy and specs already use the correct merged literal)."},
    {"target": "SPRINT.md", "found": "Step 4's terminal-3 command omits E2E_ORIGIN_PID_FILE/E2E_HOLO_KEY_WEB/DATABASE_URL while the task's locked run_cmd includes them, so the two 'verbatim' forms differ", "change": "Reconcile step 4 with the locked run_cmd (run A tolerates the shorter form only because it never respawns or reads the pidfile)."}
  ],
  "feedback": [
    "The task file's INTERACTION NOTES section (TASK-SHELL08-004.md lines 183-724) was emitted one character per line, and it carried the single most important design constraint — flow-2 must be ONE world-adaptive test — so malformed task output is a real reliability risk, not cosmetic.",
    "The RED protocol (base-SHA detached worktree plus the four-file overlay) worked exactly as written and is the best-specified RED contract I have executed; the only missing piece it should name is the origin request-log env the base harness's Gate 7.5 requires.",
    "TC-4/TC-7's 'expected: both collected' should state the numeric expectation against the exact command given (2 without --project), since a reviewer comparing raw counts will read 2 as a failure.",
    "The verify commands' DATABASE_URL=\"$DATABASE_URL\" interpolation assumes an exported cluster URL that no step creates; a one-line pointer to the bff-005 private-cluster idiom (initdb on a private port, database named holocron_nonprod, process-group kills) would save every future implementer the discovery pass."
  ]
}
```
