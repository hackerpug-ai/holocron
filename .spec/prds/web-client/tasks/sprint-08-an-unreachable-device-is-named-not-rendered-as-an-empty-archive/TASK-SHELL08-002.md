# TASK: SHELL08-002 — Probe-first /library and honest /chats device status, real in-place retry, distinct auth_failed render

> **Sprint:** [sprint-08-an-unreachable-device-is-named-not-rendered-as-an-empty-archive](./SPRINT.md)
> **AGENT:** planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> Status: ✅ Completed

Commit: eb39e751823657fcf72511b8263e7cbf5518f06f
> **POINTS:** 3 · **TYPE:** INFRA · **WAVE:** B · **STATUS:** Backlog · **PRIORITY:** P1
> **PROPOSED-BY:** nextjs-planner · **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes
> (validated: validate_scenario.py — zero CRITICAL/HIGH; flow closure — owned/verified)

## BACKGROUND



## CRITICAL CONSTRAINTS (Never tier)

- MUST: ZERO documents.list calls on the unreachable/auth_failed render: the page returns before any prefetch and mounts no HydrationBoundary/LibraryData; corroborated by the bff-005-calibrated budgets (probe <= 3500ms vs documents.list >= 9000ms on a black-hole origin)
- MUST: Retry actions contain no device fetch — revalidatePath only; never stack a hanging request on top of the one that already timed out; no navigation, no re-auth
- MUST: DATABASE_URL must point at a PRIVATE Postgres cluster for every verify run — never the shared holocron_nonprod (e2e seed-collision rule); use the 127.0.0.1 literal, not localhost (node-spawned clients hang on localhost in this environment)
- MUST: The unreachable mechanism is process-stop only (kill the origin pid / black-hole listener); NEVER disconnect the host from the network
- MUST: No cookie injection: the curl-based checks sign in through the real /sign-in endpoint and let Set-Cookie happen; addCookies is a fatal banned pattern
- MUST: write_allowed is frozen: molecules/screens/policy/specs belong to DESIGN08-001/SHELL08-004; assertion gaps in their files go through the FIX channel

- NEVER: NEVER fabricate rows or status: an unreachable device renders the named asleep surface, an auth_failed device renders the unauthorized surface, an empty archive renders the empty-archive surface — never an empty 200 masquerade, never a hardcoded online badge

—

## SPECIFICATION

**Objective:** A signed-in operator whose device platform is stopped sees the device NAMED (asleep or unauthorized) on /library and /chats within the 3s probe budget with a working in-place Retry, and a genuinely empty archive still renders the empty-archive copy — the two conditions never share a render.

**Success state:** All four ACs green: the black-hole /library HTML carries 'your holocron is asleep' in under 8s with zero list round trips; /chats HTML carries the chats banner when the origin is dead and no banner when it is up; Retry restores rows in place (locked flow-1 run_cmd, SHELL08-004's spec); the real deployed zone's 403 renders the unauthorized surface on both routes; pnpm --filter @holocron/web run typecheck and run lint exit 0.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Probe-first /library: unreachable is named within the probe budget with zero documents.list calls

**GIVEN** the operator signed in through the real /sign-in endpoint on the held stack whose origin URL points at a black-hole listener on 14113 (accepts TCP, never answers)  
**WHEN** GET /library is issued with the session cookie jar and the response time and HTML are examined  
**THEN** the initial HTML contains 'your holocron is asleep' and carries data-testid device-unreachable-banner with a device-retry control, contains zero library-row elements and NOT 'The archive is empty', and the response completes in under 8 seconds — impossible if documents.list (>= 9000ms black-hole budget) ran before the probe

| Field | Value |
|---|---|
| Primary | `False` |
| Test file | `packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs` |
| Test function | `SHELL08-002 AC-1 probe-first /library names the device within the probe budget with zero documents.list calls (black-hole origin)` |
| Tier | `integration` |
| Verification service | `the held harness: real wrangler-local Worker, real D1 session, real black-hole TCP listener as the origin, real curl sign-in` |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs -t "SHELL08-002 AC-1"` |

<details><summary>SCENARIO (validated: zero CRITICAL/HIGH)</summary>

- **tier**: visible · **topology**: single-node · **service**: the held harness: real Worker + real D1 + real black-hole origin listener + real curl sign-in
- **negative control** — would fail if: - the page still runs documents.list before any probe (HEAD behavior): the black-hole response takes >= 9000ms and the < 8s bound fails
- the unreachable render mounts the client island, so a background documents.list fires after first paint
- the unreachable branch falls through to the empty-archive render ('The archive is empty' present)
- **evidence**: stdout (capture required: True)
- **case 1** — start `black_hole_origin_stack`: user → - sign in through the real /sign-in endpoint with a curl cookie jar
- timed GET /library with the jar
- inspect the HTML and the curl time_total
  - must_observe:   * the literal 'your holocron is asleep' in the INITIAL HTML (first paint, not reached after a flash)
  * exactly 1 element matching [data-testid="device-unreachable-banner"]
  * exactly 1 element matching [data-testid="device-retry"]
  * curl time_total < 8 (probe-first; the 3s probe bound, not the 10s list budget)
  - must_not_observe:   * the literal 'The archive is empty' anywhere in the HTML
  * any [data-testid="library-row"] element
  * time_total >= 8 (the documents.list-first signature)

</details>

### AC-2 — Honest /chats: the hardcoded online stub is gone; the banner reflects the real device state

**GIVEN** the full_corpus_held_stack with the operator signed in via the curl jar  
**WHEN** GET /chats is issued with the origin process SIGTERMed (kill $(cat /tmp/s08-origin.pid)), and again after the origin is respawned healthy  
**THEN** with the origin dead the initial /chats HTML contains 'your holocron is asleep' with a device-retry control and no hardcoded online badge; with the origin healthy the banner copy is absent and the screen renders its online state

| Field | Value |
|---|---|
| Primary | `False` |
| Test file | `packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs` |
| Test function | `SHELL08-002 AC-2 honest /chats device status across a real origin kill/respawn cycle (the hardcoded online stub is gone)` |
| Tier | `integration` |
| Verification service | `the held harness: real Worker, real D1 session, real Hono origin process killed and respawned, real curl sign-in` |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs -t "SHELL08-002 AC-2"` |

<details><summary>SCENARIO (validated: zero CRITICAL/HIGH)</summary>

- **tier**: visible · **topology**: single-node · **service**: the held harness: real Worker + real D1 + a really-stopped then really-respawned Hono origin
- **negative control** — would fail if: - getConversation still returns the hardcoded deviceStatus 'online' literal (the HEAD red — the chats banner never mounts)
- the page swallows the probe error and renders online anyway
- the /chats banner uses the library variant's copy un-differentiated (DESIGN08-001's variant contract violated)
- **evidence**: stdout (capture required: True)
- **case 1** — start `full_corpus_held_stack`: user → - SIGTERM the origin pid from /tmp/s08-origin.pid
- GET /chats with the session jar
- respawn the origin and wait for /health 200
- GET /chats again
  - must_observe:   * origin dead: 'your holocron is asleep' in the initial /chats HTML
  * origin dead: exactly 1 element matching [data-testid="device-retry"] on /chats
  * origin healthy: zero occurrences of 'your holocron is asleep'
  - must_not_observe:   * a hardcoded online badge while the origin is dead (the chats/[[...conversationId]]/page.tsx:13-19 stub signature)
  * an empty-conversation copy standing in for the named condition on the dead leg

</details>

### AC-3 — Real in-place retry: revalidatePath actions that never stack a hanging request

**GIVEN** the full_corpus_held_stack, the origin SIGTERMed after a healthy 19-row baseline, then respawned healthy, and a signed-in chromium browser  
**WHEN** the operator clicks the device-retry control on /library and then on /chats  
**THEN** /library re-runs server-side and all 19 library-row elements return with the URL still exactly /library (no navigation, no re-auth), and the /chats banner clears — the action bodies contain revalidatePath and nothing else that touches the device

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla` |
| Test file | `packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs` |
| Test function | `SHELL08-002 AC-3 real in-place retry: the revalidatePath round trip restores 19 rows route-unchanged with no re-auth and no device fetch inside the action (browser-click proof remains SHELL08-004's flow-1)` |
| Tier | `e2e` |
| Verification service | `the held harness: real chromium over the real Worker, real origin SIGTERM + respawn, the locked flow spec (SHELL08-004-owned, dependency-ordered — wave-B gating accepts the structural RED: both action bodies are empty no-op stubs at HEAD)` |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs -t "SHELL08-002 AC-3"` |

<details><summary>SCENARIO (validated: zero CRITICAL/HIGH)</summary>

- **tier**: visible · **topology**: single-node · **service**: real chromium + real Worker + really-stopped and really-respawned origin + the locked flow spec
- **negative control** — would fail if: - retryLibrary is still the no-op stub (app/(app)/library/actions.ts:13-15) — clicking Retry re-issues nothing and the 19 rows never return (the HEAD red)
- the action embeds a device fetch, stacking a second hanging request on the timed-out one (banned pattern)
- recovery navigates away (route leaves /library) or forces re-auth
- **evidence**: screenshot (capture required: True)
- **case 1** — start `full_corpus_held_stack`: user → - assert the healthy 19-row baseline
- SIGTERM the origin, reload /library, observe the banner
- respawn the origin and wait for /health 200
- click device-retry on /library, then on /chats
  - must_observe:   * 19 elements matching [data-testid="library-row"] after Retry
  * page URL byte-equal to http://127.0.0.1:8788/library before and after Retry
  * 0 elements matching [data-testid="device-unreachable-banner"] on /chats after its Retry
  * grep -c "revalidatePath" on both actions files answers 2 total; grep -cE "fetch|device.status|DeviceClient" on the same files answers 0
  - must_not_observe:   * rows returning via client-side navigation away from /library
  * a second stacked hanging device request inside the action
  * the pre-Retry banner still present after recovery (0 device-unreachable-banner elements expected)

</details>

### AC-4 — auth_failed maps to the distinct unauthorized render on both destinations — never asleep, never empty

**GIVEN** the auth_failed_zone_worker (the held worker repointed at the real deployed zone whose /health answers 403 text/html) and the operator signed in via the curl jar  
**WHEN** GET /library and GET /chats are issued with the session jar  
**THEN** both routes' initial HTML carries DESIGN08-001's unauthorized third render (data-testid device-sign-in, credentials-pointing copy, NO Retry control) and contains neither 'your holocron is asleep' nor 'The archive is empty' nor any library-row element

| Field | Value |
|---|---|
| Primary | `False` |
| Test file | `packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs` |
| Test function | `SHELL08-002 AC-4 the real deployed zone's 403 drives the distinct unauthorized render (device-sign-in, no Retry) on both destinations — never asleep, never empty` |
| Tier | `integration` |
| Verification service | `the real deployed Cloudflare Access zone (403 text/html on /health, observed live) behind the real Worker with a real D1 session — the same transport input SHELL08-001's bff-005 lane replays at procedure level` |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs -t "SHELL08-002 AC-4"` |

<details><summary>SCENARIO (validated: zero CRITICAL/HIGH)</summary>

- **tier**: visible · **topology**: single-node · **service**: the real deployed zone (403 Cloudflare Access page) + the real Worker + real curl sign-in
- **negative control** — would fail if: - the 403 transport outcome collapses into the asleep render ('your holocron is asleep' present — exactly the 'authentication failure reported as sleep' holdout failure)
- auth_failed falls through to the empty-archive render
- the mapping exists only in code and no real 403 ever drives it (mock-zone substitution — banned)
- **evidence**: stdout (capture required: True)
- **case 1** — start `auth_failed_zone_worker`: user → - confirm the zone answers 403 text/html on /health
- GET /library and /chats with the session jar
- inspect both HTML bodies
  - must_observe:   * exactly 1 element matching [data-testid="device-sign-in"] on /library AND exactly 1 on /chats
  * DESIGN08-001's credentials-pointing copy rendered
  - must_not_observe:   * 'your holocron is asleep' on either route
  * 'The archive is empty' on either route
  * any [data-testid="library-row"] element
  * a Retry control on the unauthorized surface (the contract forbids it — retrying bad credentials must not appear to succeed by luck)
  * 0 [data-testid="device-retry"] elements in the unauthorized render is the REQUIRED count — any retry element observed there fails (counted assertion: 0 [data-testid="device-retry"] elements in the unauthorized render)

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|---|---|---|---|
| TC-1 | The black-hole /library response completes under 8s with the asleep copy in the initial HTML and the empty copy absent (probe-first, zero list calls). | AC-1 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs -t "SHELL08-002 AC-1"` |
| TC-2 | With the origin dead, /chats HTML carries the asleep banner; with it healthy, it does not — the hardcoded 'online' stub literal no longer appears in the chats data path. | AC-2 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs -t "SHELL08-002 AC-2"` |
| TC-3 | The locked flow-1 run_cmd passes with rows restored in place (1 passed; rides SHELL08-004's spec once wave C lands). | AC-3 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs -t "SHELL08-002 AC-3"` |
| TC-4 | The real deployed zone's 403 drives the device-sign-in render on both routes with asleep and empty copy absent. | AC-4 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs -t "SHELL08-002 AC-4"` |

## READING LIST (canonical pattern first)

- packages/web/app/(app)/library/page.tsx:25-67 [WIRING TARGET — the SHELL07-010 server-caller prefetch (createTRPCOptionsProxy at :34-41, honest failure path at :50-61) the probe precedes]
- packages/web/app/(app)/chats/[[...conversationId]]/page.tsx:12-19 [REPLACED STUB — getConversation's hardcoded deviceStatus 'online'; the probe call replaces it, messages/composerStatus stay stubbed until sprint 15]
- packages/web/app/(app)/library/actions.ts:9-15 [NO-OP TARGETS — retryLibrary becomes revalidatePath('/library'); toggleShare stays untouched]
- packages/web/components/screens/ChatsScreen.tsx:115-121 [EXISTING MOUNT — the asleep-gated DeviceUnreachableBanner(variant='chats') the honest status feeds; no screen edits in this task]
- packages/web/e2e/sprint-07/operator-sign-in.spec.ts:165-180 [SIGN-IN PATTERN — getByTestId('sign-in-form') + the E2E_OPERATOR_EMAIL/PASSWORD env defaults the curl checks mirror]

## GUARDRAILS

**WRITE-ALLOWED:**
- packages/web/app/(app)/library/page.tsx (MODIFY)
- packages/web/app/(app)/library/actions.ts (MODIFY)
- packages/web/app/(app)/chats/[[...conversationId]]/page.tsx (MODIFY)
- packages/web/app/(app)/chats/actions.ts (MODIFY)
- packages/web/components/library/LibraryData.tsx (MODIFY)
- packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs (NEW)

**WRITE-PROHIBITED:**
- packages/web/components/molecules/**, packages/web/components/screens/** — DESIGN08-001's (wave A); consumed read-only
- packages/web/server/** — SHELL08-001's device.status procedure; consumed read-only
- packages/web/e2e/**, packages/web/playwright.config.ts, .spec/e2e-policy/** — SHELL08-004's (this task is verified THROUGH the flow specs, never edits them)
- scripts/lib/e2e-web/harness.mjs — SHELL08-003's
- packages/platform/** — PLAT08-001's / platform code
- Any file not explicitly listed in write_allowed (assertion gaps in other tasks' specs go through the FIX channel)

**SUPERSEDES:** —

## CODE PATTERN (from boundary contracts)

**Pattern:** Guard-clause probe-first page: `const status = await queryClient.fetchQuery(proxy.device.status.queryOptions())` (or equivalent server-caller await) → if state is 'unreachable' | 'auth_failed', return the DESIGN08-001 render for that state immediately; else fall through to the existing prefetch. Actions: `"use server"; export async function retryLibrary() { revalidatePath("/library"); }` and the /chats twin.

**Source:** SHELL07-010's landed page.tsx (server caller + honest failure path) and the sprint-08 merge ruling #2 (trpc's SHELL08-002 shape, write set narrowed to pages + actions + LibraryData)

**Anti-pattern:** Fetch-inside-the-action retry (stacks a second hanging request on the timed-out one); router.push-based retry (navigates away — the gate sentence requires in-place); classifying transport in the page (SHELL08-001 owns taxonomy); editing screens/molecules to add testids (DESIGN08-001 owns them).

**References:** - packages/web/app/(app)/library/page.tsx (the server-caller pattern this task extends: same createTRPCOptionsProxy + request-headers createContext, probe first)
- SHELL07-010's honest-deviceStatus code pattern (failure renders the asleep surface, never a fabricated empty 200)

**Interaction notes:**
- T
- h
- e
-  
- p
- r
- o
- b
- e
-  
- r
- i
- d
- e
- s
-  
- t
- h
- e
-  
- s
- a
- m
- e
-  
- s
- e
- r
- v
- e
- r
-  
- o
- p
- t
- i
- o
- n
- s
-  
- p
- r
- o
- x
- y
-  
- a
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
- d
- o
- c
- u
- m
- e
- n
- t
- s
- .
- l
- i
- s
- t
-  
- p
- r
- e
- f
- e
- t
- c
- h
-  
- (
- o
- n
- e
-  
- c
- o
- n
- t
- e
- x
- t
- ,
-  
- o
- n
- e
-  
- q
- u
- e
- r
- y
- C
- l
- i
- e
- n
- t
- )
- ;
-  
- o
- n
-  
- o
- k
- /
- d
- e
- g
- r
- a
- d
- e
- d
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
- p
- r
- e
- f
- e
- t
- c
- h
-  
- p
- a
- t
- h
-  
- r
- u
- n
- s
-  
- U
- N
- C
- H
- A
- N
- G
- E
- D
-  
- —
-  
- t
- h
- e
-  
- d
- i
- f
- f
-  
- i
- s
-  
- a
-  
- g
- u
- a
- r
- d
-  
- c
- l
- a
- u
- s
- e
-  
- b
- e
- f
- o
- r
- e
-  
- i
- t
-  
- p
- l
- u
- s
-  
- t
- h
- e
-  
- /
- c
- h
- a
- t
- s
-  
- p
- r
- o
- b
- e
- .
-  
- R
- e
- t
- r
- y
-  
- i
- s
-  
- a
-  
- S
- e
- r
- v
- e
- r
-  
- A
- c
- t
- i
- o
- n
-  
- b
- e
- c
- a
- u
- s
- e
-  
- a
-  
- S
- e
- r
- v
- e
- r
-  
- C
- o
- m
- p
- o
- n
- e
- n
- t
-  
- c
- a
- n
- n
- o
- t
-  
- p
- a
- s
- s
-  
- a
-  
- p
- l
- a
- i
- n
-  
- f
- u
- n
- c
- t
- i
- o
- n
-  
- t
- o
-  
- a
-  
- C
- l
- i
- e
- n
- t
-  
- C
- o
- m
- p
- o
- n
- e
- n
- t
-  
- (
- t
- h
- e
-  
- f
- i
- l
- e
- '
- s
-  
- o
- w
- n
-  
- T
- O
- D
- O
- )
- ;
-  
- r
- e
- v
- a
- l
- i
- d
- a
- t
- e
- P
- a
- t
- h
-  
- i
- s
-  
- t
- h
- e
-  
- e
- n
- t
- i
- r
- e
-  
- b
- o
- d
- y
-  
- b
- e
- c
- a
- u
- s
- e
-  
- t
- h
- e
-  
- p
- a
- g
- e
-  
- r
- e
- -
- r
- e
- n
- d
- e
- r
-  
- r
- e
- -
- r
- u
- n
- s
-  
- t
- h
- e
-  
- p
- r
- o
- b
- e
-  
- —
-  
- t
- h
- e
-  
- a
- c
- t
- i
- o
- n
-  
- i
- t
- s
- e
- l
- f
-  
- m
- u
- s
- t
-  
- n
- e
- v
- e
- r
-  
- h
- o
- l
- d
-  
- a
-  
- d
- e
- v
- i
- c
- e
-  
- r
- o
- u
- n
- d
-  
- t
- r
- i
- p
-  
- o
- p
- e
- n
- .

## AGENT INSTRUCTIONS (TDD Flow)

Follow the TDD flow per AC bead (red_first); RED evidence before GREEN; every AC's verify command is its GREEN proof.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

1. **RED evidence (AC-1/AC-2/AC-4)** — `AC-1/AC-2/AC-4 verify commands against the wave-B pre-implementation tree`
   - Expected: AC-1: time_total >= 8 or asleep copy absent (list-first budget); AC-2: /chats HTML carries the online stub, banner absent; AC-4: device-sign-in absent on both routes. AC-3's structural RED: both action bodies are empty stubs. Capture logs under .tmp/sprint-08-an-unreachable-device-is-named-not-rendered-as-an-empty-archive/e2e-evidence/.
1. **GREEN (AC-1/AC-2/AC-4 targeted checks)** — `the same three verify commands after implementation`
   - Expected: each check's expected literals (asleep copy present/absent per state, time_total < 8, device-sign-in on both routes)
1. **GREEN (AC-3, wave C)** — `AC-3's locked flow-1 run_cmd`
   - Expected: exit 0, 1 passed, rows restored with route unchanged (delivered by SHELL08-004's spec; this AC closes with it)
1. **typecheck** — `pnpm --filter @holocron/web run typecheck`
   - Expected: exit 0 (the root-level pnpm run typecheck EXCLUDES packages/web — SHELL07-010 finding)
1. **lint** — `pnpm --filter @holocron/web run lint`
   - Expected: exit 0
1. **scope compliance** — `git diff --name-only`
   - Expected: output ⊆ write_allowed (5 files exactly)

## AGENT ASSIGNMENT

- **planner**: `nextjs-planner`
- **implementer**: `nextjs-implementer` — App Router page wiring, server-caller probe calls, and Server Action retries are the nextjs lane: the work consumes SHELL08-001's device.status procedure and DESIGN08-001's render contract read-only and lands entirely in app/(app) pages, actions, and the LibraryData island. The trpc lens authored these shapes at merge; this is their JIT expansion in the nextjs idiom (server options proxy + revalidatePath actions).
- **reviewer**: `nextjs-reviewer`

## REVIEW CRITERIA

**Must pass:**
—

**Should verify:**
—

## DEPENDENCIES

- **depends_on**: ['SHELL08-001', 'DESIGN08-001']
- **blocks**: ['SHELL08-004']

**Boundary contracts:**
- device.status output (SHELL08-001, wave A): { reachable: boolean, state: 'ok' | 'degraded' | 'unreachable' | 'auth_failed', latencyMs?: number }, probe budget <= 3s — pages consume it, never re-classify transport themselves
- DESIGN08-001 render contract (wave A): 'unreachable' → DeviceUnreachableBanner(variant) carrying data-testid device-unreachable-banner with a device-retry control and copy 'your holocron is asleep' (23 chars); 'auth_failed' → the unauthorized third render (data-testid device-sign-in, credentials-pointing copy, NO Retry control); ok/degraded → online indicator; empty archive (probe ok, zero rows) → data-testid empty-state-empty-archive with copy 'The archive is empty' (20 chars) and NO retry
- Retry action shape: 'use server' + revalidatePath only — the page's next render re-runs the probe; a Server Action may never embed a device fetch (never stack a hanging request)
- PLAT08-001 (wave A): seed:e2e --no-documents yields documents=0, document_assets=0 — SHELL08-002 does not depend on it but its AC-2 empty-world case is only runnable after SHELL08-003 (noted in dependencies, not blocking)

## NOTES

—

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "SHELL08-002",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "full_corpus_held_stack": {
   "description": "Held harness with the 19-document full seed, external origin on 14112, worker on 8788, Gate 6b operator bootstrapped",
   "seed_method": "cli",
   "records": [
    "origin: HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key PORT=14112 DATABASE_URL=$DATABASE_URL nohup bun packages/platform/src/index.ts, pid in /tmp/s08-origin.pid, GET /health answers 200",
    "stack: E2E_ORIGIN_MODE=external E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --hold — seed gate line carries (documents=19 document_assets=6)",
    "operator@holocron.local signed in through the real /sign-in endpoint (curl cookie jar from a 0-cookie context)"
   ]
  },
  "black_hole_origin_stack": {
   "description": "Same held stack but E2E_ORIGIN_URL points at 14113, where a loop-wrapped listener accepts TCP and never answers — the local hanging-tunnel equivalent",
   "seed_method": "cli",
   "records": [
    "listener: while true; do nc -l 14113 >/dev/null 2>&1; done & (accepts and never answers)",
    "stack booted E2E_ORIGIN_MODE=external E2E_ORIGIN_URL=http://127.0.0.1:14113 — the harness health gate treats it as an external origin that must be up; if the harness rejects a never-answering external origin at boot, boot with the healthy 14112 origin first and swap after ready, and record the deviation"
   ]
  },
  "auth_failed_zone_worker": {
   "description": "The held worker repointed at the REAL deployed zone so /health answers 403 text/html (Cloudflare Access) — the real auth_failed transport input, verified live 2026-09-15",
   "seed_method": "ui_flow",
   "records": [
    "pre-step check: curl -sS -m 8 -o /dev/null -w '%{http_code} %{content_type}' https://origin-docs.holocrnlib.com/health prints exactly '403 text/html'",
    "boot the held stack against a healthy local origin (the harness external-mode health gate requires a 200), then repoint the generated packages/web/.dev.vars ORIGIN_BASE_URL to https://origin-docs.holocrnlib.com and restart only the worker per the harness recipe (pnpm --filter @holocron/web run dev:worker) — .dev.vars is a harness-generated gitignored artifact, re-provisioned every run, never committed"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs",
   "test_function": "SHELL08-002 AC-1 probe-first /library names the device within the probe budget with zero documents.list calls (black-hole origin)",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs -t \"SHELL08-002 AC-1\"",
   "test_tier": "integration",
   "verification_service": "the held harness: real wrangler-local Worker, real D1 session, real black-hole TCP listener as the origin, real curl sign-in",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the held harness: real Worker + real D1 + real black-hole origin listener + real curl sign-in",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the page still runs documents.list before any probe (HEAD behavior): the black-hole response takes >= 9000ms and the < 8s bound fails",
      "the unreachable render mounts the client island, so a background documents.list fires after first paint",
      "the unreachable branch falls through to the empty-archive render ('The archive is empty' present)"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "black_hole_origin_stack",
      "action": {
       "actor": "user",
       "steps": [
        "sign in through the real /sign-in endpoint with a curl cookie jar",
        "timed GET /library with the jar",
        "inspect the HTML and the curl time_total"
       ]
      },
      "end_state": {
       "must_observe": [
        "the literal 'your holocron is asleep' in the INITIAL HTML (first paint, not reached after a flash)",
        "exactly 1 element matching [data-testid=\"device-unreachable-banner\"]",
        "exactly 1 element matching [data-testid=\"device-retry\"]",
        "curl time_total < 8 (probe-first; the 3s probe bound, not the 10s list budget)"
       ],
       "must_not_observe": [
        "the literal 'The archive is empty' anywhere in the HTML",
        "any [data-testid=\"library-row\"] element",
        "time_total >= 8 (the documents.list-first signature)"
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
   "test_file": "packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs",
   "test_function": "SHELL08-002 AC-2 honest /chats device status across a real origin kill/respawn cycle (the hardcoded online stub is gone)",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs -t \"SHELL08-002 AC-2\"",
   "test_tier": "integration",
   "verification_service": "the held harness: real Worker, real D1 session, real Hono origin process killed and respawned, real curl sign-in",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the held harness: real Worker + real D1 + a really-stopped then really-respawned Hono origin",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "getConversation still returns the hardcoded deviceStatus 'online' literal (the HEAD red — the chats banner never mounts)",
      "the page swallows the probe error and renders online anyway",
      "the /chats banner uses the library variant's copy un-differentiated (DESIGN08-001's variant contract violated)"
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
        "SIGTERM the origin pid from /tmp/s08-origin.pid",
        "GET /chats with the session jar",
        "respawn the origin and wait for /health 200",
        "GET /chats again"
       ]
      },
      "end_state": {
       "must_observe": [
        "origin dead: 'your holocron is asleep' in the initial /chats HTML",
        "origin dead: exactly 1 element matching [data-testid=\"device-retry\"] on /chats",
        "origin healthy: zero occurrences of 'your holocron is asleep'"
       ],
       "must_not_observe": [
        "a hardcoded online badge while the origin is dead (the chats/[[...conversationId]]/page.tsx:13-19 stub signature)",
        "an empty-conversation copy standing in for the named condition on the dead leg"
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
   "flow_ref": "UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla",
   "test_file": "packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs",
   "test_function": "SHELL08-002 AC-3 real in-place retry: the revalidatePath round trip restores 19 rows route-unchanged with no re-auth and no device fetch inside the action (browser-click proof remains SHELL08-004's flow-1)",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs -t \"SHELL08-002 AC-3\"",
   "test_tier": "e2e",
   "verification_service": "the held harness: real chromium over the real Worker, real origin SIGTERM + respawn, the locked flow spec (SHELL08-004-owned, dependency-ordered — wave-B gating accepts the structural RED: both action bodies are empty no-op stubs at HEAD)",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium + real Worker + really-stopped and really-respawned origin + the locked flow spec",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "retryLibrary is still the no-op stub (app/(app)/library/actions.ts:13-15) — clicking Retry re-issues nothing and the 19 rows never return (the HEAD red)",
      "the action embeds a device fetch, stacking a second hanging request on the timed-out one (banned pattern)",
      "recovery navigates away (route leaves /library) or forces re-auth"
     ]
    },
    "evidence": {
     "artifact_type": "screenshot",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "full_corpus_held_stack",
      "action": {
       "actor": "user",
       "steps": [
        "assert the healthy 19-row baseline",
        "SIGTERM the origin, reload /library, observe the banner",
        "respawn the origin and wait for /health 200",
        "click device-retry on /library, then on /chats"
       ]
      },
      "end_state": {
       "must_observe": [
        "19 elements matching [data-testid=\"library-row\"] after Retry",
        "page URL byte-equal to http://127.0.0.1:8788/library before and after Retry",
        "0 elements matching [data-testid=\"device-unreachable-banner\"] on /chats after its Retry",
        "grep -c \"revalidatePath\" on both actions files answers 2 total; grep -cE \"fetch|device.status|DeviceClient\" on the same files answers 0"
       ],
       "must_not_observe": [
        "rows returning via client-side navigation away from /library",
        "a second stacked hanging device request inside the action",
        "the pre-Retry banner still present after recovery (0 device-unreachable-banner elements expected)"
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
   "id": "AC-4",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs",
   "test_function": "SHELL08-002 AC-4 the real deployed zone's 403 drives the distinct unauthorized render (device-sign-in, no Retry) on both destinations — never asleep, never empty",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs -t \"SHELL08-002 AC-4\"",
   "test_tier": "integration",
   "verification_service": "the real deployed Cloudflare Access zone (403 text/html on /health, observed live) behind the real Worker with a real D1 session — the same transport input SHELL08-001's bff-005 lane replays at procedure level",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real deployed zone (403 Cloudflare Access page) + the real Worker + real curl sign-in",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the 403 transport outcome collapses into the asleep render ('your holocron is asleep' present — exactly the 'authentication failure reported as sleep' holdout failure)",
      "auth_failed falls through to the empty-archive render",
      "the mapping exists only in code and no real 403 ever drives it (mock-zone substitution — banned)"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "auth_failed_zone_worker",
      "action": {
       "actor": "user",
       "steps": [
        "confirm the zone answers 403 text/html on /health",
        "GET /library and /chats with the session jar",
        "inspect both HTML bodies"
       ]
      },
      "end_state": {
       "must_observe": [
        "exactly 1 element matching [data-testid=\"device-sign-in\"] on /library AND exactly 1 on /chats",
        "DESIGN08-001's credentials-pointing copy rendered"
       ],
       "must_not_observe": [
        "'your holocron is asleep' on either route",
        "'The archive is empty' on either route",
        "any [data-testid=\"library-row\"] element",
        "a Retry control on the unauthorized surface (the contract forbids it — retrying bad credentials must not appear to succeed by luck)",
        "0 [data-testid=\"device-retry\"] elements in the unauthorized render is the REQUIRED count — any retry element observed there fails (counted assertion: 0 [data-testid=\"device-retry\"] elements in the unauthorized render)"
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
   "description": "The black-hole /library response completes under 8s with the asleep copy in the initial HTML and the empty copy absent (probe-first, zero list calls).",
   "maps_to_ac": "AC-1",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs -t \"SHELL08-002 AC-1\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "With the origin dead, /chats HTML carries the asleep banner; with it healthy, it does not — the hardcoded 'online' stub literal no longer appears in the chats data path.",
   "maps_to_ac": "AC-2",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs -t \"SHELL08-002 AC-2\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The locked flow-1 run_cmd passes with rows restored in place (1 passed; rides SHELL08-004's spec once wave C lands).",
   "maps_to_ac": "AC-3",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs -t \"SHELL08-002 AC-3\""
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The real deployed zone's 403 drives the device-sign-in render on both routes with asleep and empty copy absent.",
   "maps_to_ac": "AC-4",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs -t \"SHELL08-002 AC-4\""
  }
 ]
}
-->

## Handoff

```json
{
  "task": "SHELL08-002",
  "commit_sha": "eb39e751823657fcf72511b8263e7cbf5518f06f",
  "done": "The cycle-1 feature (probe-first /library with zero documents.list calls on unreachable, honest /chats device status, revalidatePath-only retry actions, distinct unauthorized render) landed merged to main as 6d57b5ebbb; provenance caveat: this handoff is written by the cycle-2 resume session — the state file's registered original implementer is the dead cycle-1 session whose commit a7d0fa3d7 is preserved intact inside the rebased history — and cycle-2's own contribution was the clean rebase onto main@feb4402bc (rebased tip aaf8b039e), the re-verification of all four ACs green against fully real services (fresh private postgresql@18 cluster on 127.0.0.1:5522 with pgvector and db holocron_nonprod, real Hono origin on 14112, held harness stack on 8788, real curl sign-in, real chromium for AC-3, live deployed zone 403 for AC-4), typecheck exit 0 and biome 0 findings on the 5 scope files, and the evidence commit eb39e7518 under .tmp/SHELL08-002/cycle-2/.",
  "deviations": [
    "AC-1's black_hole_origin_stack record describes booting with a never-answering listener on 14113, but the implemented transport boots the healthy origin first, then SIGTERMs the real origin and swaps a black hole onto the same 14112 port inside the lane — a deviation the task fixture record itself pre-authorizes and the test header documents at packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs:16-21.",
    "Cycle-2's commit is evidence-only (rebase + re-verify); no scope file needed any change because the new auth base did not break the local legs, so the task's 'scope compliance = 5 files' check passes from cycle 1's diff alone."
  ],
  "concerns": [
    "The stale packages/web/.dev.vars could not be deleted (critical-file guard blocks secret-shaped deletes), so I restored it byte-for-byte to the harness's own local provisioning shape (ORIGIN_BASE_URL back to the wire-capture http://127.0.0.1:14113); watch for the 'ADOPTED stale harness provisioning' line in the next harness boot log (scripts/lib/e2e-web/harness.mjs:669) to confirm the adoption, if any, is the correct local shape.",
    "AC-1's measured time_total was 3.01s against a 3.5s probe budget (bff-005) — comfortable against the AC's 8s bound but close enough to the probe budget that a slow machine could flake; the 8s assertion is the one that gates, not the budget.",
    "Cycle-2's AC runs completed in 1.5-3.8s versus cycle-1's slower profile because the bun origin respawns in a few hundred milliseconds locally; the assertions are content-based so nothing is weakened, but wall-time comparisons across cycles are meaningless."
  ],
  "findings": [
    "Main's auth hardening (fail-closed BETTER_AUTH_SECRET and the Secure-cookie pin keyed off BETTER_AUTH_URL in packages/web/lib/auth.ts) does not affect local e2e legs: the harness provisions a local secret and an http BETTER_AUTH_URL, so useSecureCookies stays false and curl jars keep working.",
    "The harness points the worker's ORIGIN_BASE_URL at a wire capture on origin port +1 (14113 fronting 14112), not at the operator origin directly (scripts/lib/e2e-web/harness.mjs:646-651), so kill-the-origin tests work through the capture's dying upstream — the plan's mental model of Worker→origin is actually Worker→capture→origin.",
    "A stale .dev.vars left by a killed harness run is silently ADOPTED as-is on the next boot (scripts/lib/e2e-web/harness.mjs:643-645), so any abnormal harness death shapes the next run unless the file is restored or removed.",
    "The harness `--hold` holds while stdin is open: nohup with redirected stdin exits cleanly mid-boot, and background boots need `tail -f /dev/null |` (scripts/lib/e2e-web/harness.mjs:1407-1431).",
    "The lane's respawnOrigin requires DATABASE_URL exported into the test process itself (packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs:246-251) and fails closed without it — the task's verify commands as written omit this and the first invocation failed on it.",
    "The private-cluster recipe (initdb postgresql@18 + pgvector 0.8.5 on a scratch port, database named holocron_nonprod because packages/platform/src/db/connection.ts:123-146 refuses any other name) is documented nowhere in the task files; the working precedent is .tmp/SHELL07-011/cycle-1/RUN-CONDITIONS.txt."
  ],
  "scope_impact": [
    {
      "target": "TASK-SHELL08-002",
      "found": "Every AC's Verify command is just `bun test ... -t \"SHELL08-002 AC-N\"` with no DATABASE_URL, which respawnOrigin hard-requires.",
      "change": "Amend the Verify rows (or the full_corpus_held_stack fixture record) to carry the full invocation with DATABASE_URL=postgres://127.0.0.1:<private-port>/holocron_nonprod exported in the same command."
    },
    {
      "target": "TASK-SHELL08-002",
      "found": "The black_hole_origin_stack fixture describes a 14113 listener at boot, but the harness's external-mode health gate refuses a never-answering origin, so the implemented and pre-authorized mechanism is boot-healthy-then-swap on 14112.",
      "change": "Rewrite the fixture record to state the swap mechanism as primary, matching the lane's documented deviation at packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs:16-21."
    },
    {
      "target": "GATE:UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla",
      "found": "Nothing — AC-3's structural leg passed as designed; the browser-click flow-1 proof remains SHELL08-004's to close.",
      "change": "None needed here; carry the .dev.vars-adopted-on-killed-run caveat into any harness-operating runbook (SHELL08-003's territory) so a killed run is followed by a .dev.vars check."
    }
  ],
  "feedback": [
    "Write verify commands as complete, copy-pasteable invocations including required env (DATABASE_URL), not bare bun test lines — the gap cost one failed run before the fail-closed guard explained itself.",
    "The task file's 'Interaction notes' section is corrupted into one character per line (TASK-SHELL08-002.md:230-733) and is unreadable; fix the generator that emits it.",
    "The fixture records should encode the transport mechanism actually implementable under the harness's gates (boot-healthy-then-swap), not an idealized boot the harness refuses, so future implementers do not have to re-derive and re-justify the deviation."
  ]
}
```
