# TASK: DESIGN08-001 — The device-state render contract: a two-state failure matrix (asleep / unauthorized), two-tier copy from one source, and the governed testid contract

> **Sprint:** [sprint-08-an-unreachable-device-is-named-not-rendered-as-an-empty-archive](./SPRINT.md)
> **AGENT:** planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> Status: ✅ Completed

Commit: 9f005dfd5288625cc3c787044cf59063394f569b
> **POINTS:** 5 · **TYPE:** DESIGN · **WAVE:** A · **STATUS:** Backlog · **PRIORITY:** P0
> **PROPOSED-BY:** frontend-designer · **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no
> (validated: validate_scenario.py — zero CRITICAL/HIGH; flow closure — owned/verified)

## BACKGROUND

At HEAD the failure surface is one-state and duplicated: DeviceUnreachableBanner.tsx:21-30 renders a single-row strip with 'your holocron is asleep' hardcoded at :23, no muted tier, a required onRetry (:8), and zero testids; EmptyState.tsx:48-53 hardcodes the SAME two asleep strings in its CONTENT map; DeviceStatusIndicator.tsx:4 types status as 'online' | 'asleep' with the dot at :41-44 (online→bg-success, else bg-muted-foreground); LibraryScreen.tsx:30 and ChatsScreen.tsx:65 carry the same two-value deviceStatus union. The sprint needs a third state (auth_failed from SHELL08-001's taxonomy), a single copy source, and the governed testid literals the amended surface policy and both locked flow specs assert. This task owns the RENDER contract only — SHELL08-002 wires real query outcomes into it; both locked flows are SHELL08-004's, so every flow-bearing AC here is primary:false with flow_ref:null, verified through story-level checks with the flow specs cited as e2e corroboration.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: copy literals verbatim — 'your holocron is asleep', 'Everything here needs the device. Nothing has been lost.', 'your holocron is asking you to sign in again', 'The device is awake, but it refused this browser's credentials. Nothing has been lost.', 'Sign in again', 'Retry', 'The archive is empty' — these are the flow specs' and gate step 8's pinned oracles; no paraphrase, no punctuation drift.
- MUST: the merge-ruled testid literals exactly — device-unreachable-banner (NOT device-status-banner; MERGE-ANALYSIS.md:29, 2-of-3 lenses + the flow owner), device-retry, device-sign-in, empty-state-{variant} (empty-archive renders data-testid="empty-state-empty-archive").
- MUST: NO Retry control in the unauthorized render — retry is asleep-only; the unauthorized state's single action is 'Sign in again' navigating to /sign-in.
- MUST: EmptyState remains a distinct component from the banner; the banner composes the DeviceStatusIndicator atom for its dot rather than reimplementing it.
- MUST: token discipline — every colour via tokens (bg-destructive, bg-muted-foreground, bg-success), every size via the GLOBAL text utilities; no hex/rgb literals, no off-scale sizes. styles/tokens.css is a CONSTITUTION file: consumed, never edited.

- NEVER: no new dependency — no package.json or pnpm-lock.yaml edit of any kind.
- NEVER: no fabricated rows — non-online renders show the banner and nothing else on the data surface.

- STRICTLY: write scope is the component/lib files listed below plus their adjacent .stories.tsx files; the flow specs, the policy files, the app wiring, and the server tree are consumed or cited, never edited.

## SPECIFICATION

**Objective:** A device failure renders as a designed two-state matrix, not an empty archive: each state named in the device's own lowercase voice with one muted reassurance tier closing 'Nothing has been lost.', copy defined exactly once in lib/device-status-copy.ts and consumed by banner, operator EmptyState, and public-reader error page alike, every render target addressable by the governed testid literals, and the unauthorized state carrying a destructive-dot indicator and a sign-in action instead of retry.

**Success state:** pnpm sandbox:capture exits 0 over the new story matrix (4 banner state-stories + unauthorized indicator story indexed); the built bundles carry every oracle string and testid literal; production source under components/ and app/ contains zero hardcoded copies of the device-state copy; web-scoped typecheck and lint are clean; the locked flow specs' asleep-leg assertions (gate steps 4-6) and the human read (step 8) resolve against this contract's literals.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1

**GIVEN**   
**WHEN**   
GIVEN the real Storybook production build over the sprint-08 banner, WHEN the banner renders state asleep in either variant (stories molecules-deviceunreachablebanner--asleep-library and --asleep-chats), THEN the primary tier reads exactly 'your holocron is asleep', the muted tier reads exactly 'Everything here needs the device. Nothing has been lost.', a control labelled exactly 'Retry' carries data-testid="device-retry", and the banner root carries data-testid="device-unreachable-banner" with data-state="asleep" and data-variant="library"|"chats".

| Field | Value |
|---|---|
| Primary | `False` |
| Test file | `packages/web/components/molecules/DeviceUnreachableBanner.stories.tsx` |
| Test function | `AsleepLibrary / AsleepChats` |
| Tier | `integration` |
| Verification service | `the real Storybook 10 vite production build (pnpm sandbox:capture) over the real components; e2e corroboration — SHELL08-004's packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts and empty-vs-unreachable.spec.ts assert this copy and the Retry control in real chromium against a real SIGTERM'd origin (gate steps 5-6)` |
| Surface policy | `n/a (component-contract story check, not a governed Playwright spec)` |
| Verify | `['cd packages/web && pnpm sandbox:capture → exit 0', 'python3 -c "import json; e=json.load(open(\'storybook-static/index.json\'))[\'entries\']; need=[\'molecules-deviceunreachablebanner--asleep-library\',\'molecules-deviceunreachablebanner--asleep-chats\',\'molecules-deviceunreachablebanner--unauthorized-library\',\'molecules-deviceunreachablebanner--unauthorized-chats\',\'components-devicestatusindicator--unauthorized\']; print(\'missing:\', [k for k in need if k not in e])" → prints missing: []', "grep -r -c -F 'Everything here needs the device. Nothing has been lost.' packages/web/storybook-static → at least one storybook-static/*.js line with count >= 1", "grep -r -l -F 'device-retry' packages/web/storybook-static → at least one bundle path printed"]` |

<details><summary>SCENARIO (validated: zero CRITICAL/HIGH)</summary>

- **tier**: visible · **topology**: single-node · **service**: the real Storybook vite production build over the real banner component; the locked flow specs' chromium runs corroborate at e2e tier (SHELL08-004-owned, cited not owned)
- **negative control** — would fail if: - the two tiers collapse to the single hardcoded line the incumbent ships (a static one-string strip)
- the muted reassurance tier is dropped, leaving only 'your holocron is asleep' with an action
- the testid literals are renamed (e.g. the originally-proposed device-status-banner) so the amended surface policy and both flow specs find no product target
- the copy is paraphrased so the flow specs' and gate step 8's pinned literals no longer match
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `storybook_states`: user → - run `pnpm sandbox:capture` in packages/web
- read storybook-static/index.json for the four banner state-story ids
- grep the built bundles for the asleep copy and testid literals
  - must_observe:   * index.json contains `molecules-deviceunreachablebanner--asleep-library` and `molecules-deviceunreachablebanner--asleep-chats`
  * a built bundle contains the literal `your holocron is asleep`
  * a built bundle contains the literal `Everything here needs the device. Nothing has been lost.`
  * a built bundle contains the literal `device-retry`
  - must_not_observe:   * 0 state-matrix story ids in index.json (the incumbent names only --chats and --library with no state axis)
  * the empty-archive string `The archive is empty` in any asleep story's render copy
  * no muted tier at all in the asleep render

</details>

### AC-2

**GIVEN**   
**WHEN**   
GIVEN the same real production build, WHEN the banner renders state unauthorized (stories --unauthorized-library and --unauthorized-chats), THEN the primary tier reads exactly 'your holocron is asking you to sign in again', the muted tier reads exactly 'The device is awake, but it refused this browser's credentials. Nothing has been lost.', the banner root carries data-state="unauthorized", and the render's single action is labelled exactly 'Sign in again' with data-testid="device-sign-in" navigating to /sign-in — with NO Retry control and no device-retry testid anywhere in that state's render.

| Field | Value |
|---|---|
| Primary | `False` |
| Test file | `packages/web/components/molecules/DeviceUnreachableBanner.stories.tsx` |
| Test function | `UnauthorizedLibrary / UnauthorizedChats` |
| Tier | `integration` |
| Verification service | `the real Storybook vite production build over the real banner component; DOM-level exclusivity (no Retry control in this state) is review-verified against the component source by nextjs-reviewer — no gated flow exists for this state this sprint (declared dark within the task)` |
| Surface policy | `n/a (component-contract story check, not a governed Playwright spec)` |
| Verify | `["grep -r -l -F 'your holocron is asking you to sign in again' packages/web/storybook-static → at least one bundle path printed", 'grep -r -l -F "refused this browser\'s credentials" packages/web/storybook-static → at least one bundle path printed', "grep -r -l -F 'device-sign-in' packages/web/storybook-static → at least one bundle path printed", 'pnpm --filter @holocron/web run typecheck → exit 0 (the union widening compiles)']` |

<details><summary>SCENARIO (validated: zero CRITICAL/HIGH)</summary>

- **tier**: visible · **topology**: single-node · **service**: the real Storybook vite production build; this state's browser-tier absence this sprint is the declared holdout (SPRINT.md Deferred #4), with procedure-level auth_failed exercised by SHELL08-001's bff-005 lane
- **negative control** — would fail if: - a single reused string renders for every failure — the asleep wording 'your holocron is asleep' shown on an auth failure, the exact defect this matrix exists to prevent
- the Retry control is reused across both states, offering a no-op retry to a browser whose credentials were refused
- the sign-in action is stubbed to a non-navigating button, leaving the refused browser no path back in
- the copy is hardcoded in the component instead of the module, recreating the duplication AC-3 removes
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `storybook_states`: user → - run `pnpm sandbox:capture` in packages/web
- grep the built bundles for the unauthorized copy and action literals
- reviewer reads the banner's state branch: Retry bound to asleep only
  - must_observe:   * a built bundle contains the literal `your holocron is asking you to sign in again`
  * a built bundle contains the literal `The device is awake, but it refused this browser's credentials. Nothing has been lost.`
  * a built bundle contains the literal `device-sign-in`
  * the unauthorized action's destination is the route `/sign-in`
  - must_not_observe:   * no Retry control in the unauthorized render (review-verified: the Retry branch is asleep-only)
  * the asleep primary `your holocron is asleep` reused for the auth-failed state
  * an empty action row (0 actions in this state)

</details>

### AC-3

**GIVEN**   
**WHEN**   
GIVEN lib/device-status-copy.ts exists as the one definition site for the device-state copy, WHEN production source under packages/web/components and packages/web/app is searched for the asleep literals, THEN zero hardcoded copies remain (RED today: DeviceUnreachableBanner.tsx:23 and EmptyState.tsx:50 both hardcode 'your holocron is asleep') and both DeviceUnreachableBanner and EmptyState import from @/lib/device-status-copy — so one edit to the module changes the banner, the operator EmptyState, and the public-reader error page (app/(public)/d/[token]/error.tsx:27) together.

| Field | Value |
|---|---|
| Primary | `False` |
| Test file | `packages/web/lib/device-status-copy.ts` |
| Test function | `single-source import graph` |
| Tier | `integration` |
| Verification service | `real source-tree greps plus the real vite build (the AC-1 capture fails to compile a broken import) over the real component tree` |
| Surface policy | `n/a (component-contract story check, not a governed Playwright spec)` |
| Verify | `["grep -rn -F 'your holocron is asleep' packages/web/components packages/web/app → no output (grep exits 1 — zero hardcoded copies)", "grep -rn -F 'your holocron is asleep' packages/web/lib/device-status-copy.ts → exactly 1 line", "grep -rln -F 'device-status-copy' packages/web/components packages/web/app → prints both components/molecules/DeviceUnreachableBanner.tsx and components/molecules/EmptyState.tsx (2 paths)", "grep -rn -F 'Everything here needs the device. Nothing has been lost.' packages/web/lib/device-status-copy.ts → exactly 1 line"]` |

<details><summary>SCENARIO (validated: zero CRITICAL/HIGH)</summary>

- **tier**: visible · **topology**: single-node · **service**: real source greps over the real component tree plus the real Storybook vite build compiling the import graph
- **negative control** — would fail if: - the strings stay hardcoded in the two components (the incumbent duplication — today's two definition sites)
- only one consumer is rewired, so changing the module changes the banner but leaves the public-reader error page on the old hardcoded copy (an unchanged duplicate)
- a second copy of the string is pasted into a story or screen as a convenience literal, recreating the drift the module exists to remove
- **evidence**: stdout (capture required: True)
- **case 1** — start `storybook_states`: user → - grep production source for the asleep literals
- grep the module for its definition sites
- grep for the module's importers
  - must_observe:   * grep over components/ and app/ for `your holocron is asleep` prints `0` matching lines
  * grep over lib/device-status-copy.ts prints exactly `1` definition line
  * the importer grep prints exactly the `2` paths DeviceUnreachableBanner.tsx and EmptyState.tsx
  - must_not_observe:   * 0 importers of the copy module (an orphaned single source)
  * hardcoded copies left in components/ or app/ (an empty result is required there)

</details>

### AC-4

**GIVEN**   
**WHEN**   
GIVEN EmptyState variant empty-archive rendered without onAction, WHEN it renders, THEN the root carries data-testid="empty-state-empty-archive" (the empty-state-{variant} shape) with data-variant="empty-archive", the title reads exactly 'The archive is empty' with description 'Dispatch a run and it will land here.', and no action control renders (the existing actionLabel && onAction gating at EmptyState.tsx:90-96 holds).

| Field | Value |
|---|---|
| Primary | `False` |
| Test file | `packages/web/components/molecules/EmptyState.stories.tsx` |
| Test function | `EmptyArchive` |
| Tier | `integration` |
| Verification service | `real source and built-bundle greps over the real EmptyState; e2e corroboration — SHELL08-004's empty-vs-unreachable.spec.ts run A (gate step 4) records copyA='The archive is empty', retryControlCount=0, bannerAbsent=true in real chromium over a real empty-seeded archive` |
| Surface policy | `n/a (component-contract story check, not a governed Playwright spec)` |
| Verify | `["grep -rn -F 'The archive is empty' packages/web/components packages/web/app --include='*.tsx' → exactly 1 line (components/molecules/EmptyState.tsx)", "grep -n -F 'empty-state-' packages/web/components/molecules/EmptyState.tsx → prints the root testid line", "grep -n -F 'actionLabel && onAction' packages/web/components/molecules/EmptyState.tsx → prints the gating line", "grep -r -l -F 'empty-state-' packages/web/storybook-static → at least one bundle path printed (the prefix ships in the built artifact)"]` |

<details><summary>SCENARIO (validated: zero CRITICAL/HIGH)</summary>

- **tier**: visible · **topology**: single-node · **service**: real source and built-bundle greps; gate step 4's run-A chromium artifact is the empty-archive render's e2e proof (cited, SHELL08-004-owned)
- **negative control** — would fail if: - the root testid is renamed away from the merge-ruled empty-state-empty-archive literal (e.g. the bare 'empty-archive' or a generic 'empty-state'), so the amended policy's product target finds nothing
- a Retry control renders without onAction (the empty archive offering a device retry it cannot perform)
- the empty-archive copy drifts from the deck-transcribed literal, breaking run A's copyA oracle
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `storybook_states`: user → - grep EmptyState.tsx for the empty-archive literal, the root testid, and the action gating
- grep the built bundles for the testid prefix
  - must_observe:   * exactly `1` source line contains `The archive is empty` (EmptyState.tsx)
  * the root testid template reads `empty-state-${variant}` so the empty-archive literal is `empty-state-empty-archive`
  * a built bundle contains the literal `empty-state-`
  * the action gate still reads `actionLabel && onAction`
  - must_not_observe:   * 0 matching lines for the empty-archive literal (copy deleted instead of kept)
  * no root testid on the Empty root
  * an action control in the no-onAction render (the gate left empty)

</details>

### AC-5

**GIVEN**   
**WHEN**   
GIVEN DeviceStatusIndicator's status union gains 'unauthorized', WHEN the asleep and unauthorized stories render (components-devicestatusindicator--asleep, --unauthorized), THEN the asleep dot keeps the quiet bg-muted-foreground class, the unauthorized dot resolves bg-destructive, and online stays bg-success — colour expressed only through these token classes.

| Field | Value |
|---|---|
| Primary | `False` |
| Test file | `packages/web/components/DeviceStatusIndicator.stories.tsx` |
| Test function | `Unauthorized` |
| Tier | `integration` |
| Verification service | `real source greps over the real indicator component plus the real Storybook build indexing and shipping the unauthorized story and its token classes` |
| Surface policy | `n/a (component-contract story check, not a governed Playwright spec)` |
| Verify | `["grep -n -F 'bg-destructive' packages/web/components/DeviceStatusIndicator.tsx → prints the dot's class line", "grep -n -F 'bg-muted-foreground' packages/web/components/DeviceStatusIndicator.tsx → prints the asleep dot line", 'python3 -c "import json; e=json.load(open(\'packages/web/storybook-static/index.json\'))[\'entries\']; print(\'components-devicestatusindicator--unauthorized\' in e)" → prints True', "grep -r -l -F 'bg-destructive' packages/web/storybook-static → at least one bundle path printed"]` |

<details><summary>SCENARIO (validated: zero CRITICAL/HIGH)</summary>

- **tier**: visible · **topology**: single-node · **service**: the real indicator component's token classes and the real Storybook production build carrying them
- **negative control** — would fail if: - the unauthorized state reuses the asleep dot's muted class, erasing the one chromatic signal that separates refused-credentials from a sleeping device (a wrong constant)
- a hardcoded hex literal replaces the token classes, breaking the CONSTITUTION token rule
- the union is not widened, so the typecheck fails on SHELL08-002's unauthorized feed (a static two-value union)
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `storybook_states`: user → - read the indicator's dot class branch
- run the capture and confirm the unauthorized story is indexed
  - must_observe:   * DeviceStatusIndicator.tsx contains the literal `bg-destructive` bound to the unauthorized status
  * DeviceStatusIndicator.tsx retains `bg-muted-foreground` for asleep and `bg-success` for online
  * index.json contains `components-devicestatusindicator--unauthorized` (prints True)
  - must_not_observe:   * 0 occurrences of `bg-destructive` in the indicator (no destructive branch)
  * a raw hex literal in the dot's className
  * no unauthorized story indexed (an empty story set for the new state)

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|---|---|---|---|
| TC-1 | The capture exits 0 and index.json gains all 5 pinned story ids (4 banner matrix + 1 indicator). | AC-1, AC-2, AC-5 | `bun test packages/web/e2e/sprint-08/design08-001-render-contract.test.mjs -t "DESIGN08-001 TC-1"` |
| TC-2 | The built bundles carry the asleep two-tier copy and the device-retry testid literal. | AC-1 | `bun test packages/web/e2e/sprint-08/design08-001-render-contract.test.mjs -t "DESIGN08-001 TC-2"` |
| TC-3 | The built bundles carry the unauthorized copy and the device-sign-in literal; the Retry branch is asleep-only in source (review-verified where grep cannot decide DOM exclusivity). | AC-2 | `bun test packages/web/e2e/sprint-08/design08-001-render-contract.test.mjs -t "DESIGN08-001 TC-3"` |
| TC-4 | Single-source: 0 hardcoded asleep literals under components/ and app/, exactly 1 definition in lib/device-status-copy.ts, exactly the 2 expected importers. | AC-3 | `bun test packages/web/e2e/sprint-08/design08-001-render-contract.test.mjs -t "DESIGN08-001 TC-4"` |
| TC-5 | The empty-archive literal has exactly 1 source site, the root testid follows empty-state-{variant}, and the action gate still requires onAction. | AC-4 | `bun test packages/web/e2e/sprint-08/design08-001-render-contract.test.mjs -t "DESIGN08-001 TC-5"` |
| TC-6 | Web-scoped typecheck and lint are clean (the root `pnpm run typecheck` EXCLUDES packages/web — SHELL07-010 finding). | AC-2, AC-5 | `bun test packages/web/e2e/sprint-08/design08-001-render-contract.test.mjs -t "DESIGN08-001 TC-6"` |

## READING LIST (canonical pattern first)

- `packages/web/components/molecules/DeviceUnreachableBanner.tsx` lines 4-9 (props: required onRetry, optional unfed lastSeen), 21-30 (single-row strip; hardcoded 'your holocron is asleep' at :23; Retry at :27-29; zero testids today) — PRIMARY TARGET: 
- `packages/web/components/molecules/EmptyState.tsx` lines 18-23 (variant union), 39-76 (CONTENT — device-asleep strings :48-53 duplicate the banner's; empty-archive :54-59), 78-99 (render — root <Empty> at :82 spreads props natively so data-testid lands without touching ui/empty.tsx; action gated on `actionLabel && onAction` at :90-96) — COPY + TESTID TARGET: 
- `packages/web/components/DeviceStatusIndicator.tsx` lines 4 (status union), 39-45 (dot: online→bg-success, else bg-muted-foreground — the unauthorized branch lands here) — DOT CONTRACT: 
- `packages/web/components/screens/LibraryScreen.tsx + ChatsScreen.tsx` lines Library :30 (union), :94 (asleep gate), :98-100 (banner mount), :121-128 (row/empty suppression); Chats :65, :115, :119-121 (same shape) — PROP UNION + GATING: 
- `.spec/prds/web-client/designs/COMPONENT-GAPS.md` lines 202 ('Retry + last seen 4 min ago in Cockpit; your holocron is asleep + Retry in Library') and 205 (the Empty family) — the deck-transcribed voice the copy map encodes — DECK EVIDENCE: 

## GUARDRAILS

**WRITE-ALLOWED:**
- packages/web/components/molecules/DeviceUnreachableBanner.tsx (MODIFY)
- packages/web/components/molecules/DeviceUnreachableBanner.stories.tsx (MODIFY)
- packages/web/components/molecules/EmptyState.tsx (MODIFY)
- packages/web/components/molecules/EmptyState.stories.tsx (MODIFY)
- packages/web/components/DeviceStatusIndicator.tsx (MODIFY)
- packages/web/components/DeviceStatusIndicator.stories.tsx (MODIFY)
- packages/web/components/screens/LibraryScreen.tsx (MODIFY)
- packages/web/components/screens/ChatsScreen.tsx (MODIFY)
- packages/web/components/screens/LibraryScreen.stories.tsx (MODIFY)
- packages/web/components/screens/ChatsScreen.stories.tsx (MODIFY)
- packages/web/lib/device-status-copy.ts (NEW)
- packages/web/e2e/sprint-08/design08-001-render-contract.test.mjs (NEW)

**WRITE-PROHIBITED:**
—

**SUPERSEDES:** —

## CODE PATTERN (from boundary contracts)

**Pattern:** 

**Source:** 

**Anti-pattern:** 

**References:** —

## AGENT INSTRUCTIONS (TDD Flow)

Follow the TDD flow per AC bead (skipped); RED evidence before GREEN; every AC's verify command is its GREEN proof.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)


## AGENT ASSIGNMENT

- **planner**: `nextjs-planner`
- **implementer**: `nextjs-implementer` — Trio reassigned to the nextjs suite at publication — the assignment resolver registers no design-authored suite; frontend-designer remains the authoring specialist (proposed_by) and nextjs-implementer executes its render contract verbatim. 
- **reviewer**: `nextjs-reviewer`
- reviewer rationale: nextjs-reviewer (AGENTS.md:101 — Server/Client boundary correctness, data fetching, caching, security) over the generic code-reviewer: this contract's risk surface is web-client-specific — prop-union widening rippling into SHELL08-002's pages/actions/LibraryData wiring, the (public) d/[token]/error.tsx boundary that consumes EmptyState as its one sanctioned 'use client' file, client-component composition, and token/testid discipline in the Next.js tree. code-reviewer is the fallback only if nextjs-reviewer is unavailable.

## REVIEW CRITERIA

**Must pass:**
- All five oracle copy strings render verbatim from the module — banner (both states), EmptyState device-asleep, and the empty-archive title.
- The merge-ruled testid literals are exact: device-unreachable-banner (+ data-state/data-variant), device-retry, device-sign-in, empty-state-{variant}.
- No Retry control in the unauthorized render; its single action navigates to /sign-in.
- Non-online deviceStatus suppresses rows and empty-states on both screens (no stale cache render side).
- DeviceStatusIndicator: unauthorized→bg-destructive, asleep→bg-muted-foreground, online→bg-success; zero hex literals, zero off-scale sizes.
- app/(public)/d/[token]/error.tsx untouched as a file; its treatment changes only transitively (shared module string + root testid).
- SCOPE: git diff --name-only ⊆ write_allowed; no package.json/lockfile delta.

**Should verify:**
- The copy module is imported by exactly the two components (no story-file literals of product copy outside args demonstrating the atom).
- The four banner stories cover the full state x variant matrix with no dead story left behind.
- pnpm --filter @holocron/web run typecheck and run lint exit 0.

## DEPENDENCIES

- **depends_on**: —
- **blocks**: ['SHELL08-002', 'SHELL08-004']

**Boundary contracts:**
- Classification seam: any non-401/403 device failure → asleep (the umbrella device-problem state); explicit 401/403 → unauthorized. This task expresses the seam as the prop union; SHELL08-002 feeds it from SHELL08-001's device.status states.
- Render side of 'zero rows + no stale cache': both screens suppress rows, empty-states, and input surfaces for every non-online value of the union (extends today's asleep gating at LibraryScreen.tsx:94-128, ChatsScreen.tsx:115-121).
- EmptyState device-asleep stays the PUBLIC-READER treatment: distinct component from the banner, copy now imported from the module, no other change to the (public) error page.
- lastSeen stays an optional unfed prop (declared deviation, SPRINT.md Deferred; nothing in the repo records a device last-seen time).

## NOTES

- Merge-ruling binds (MERGE-ANALYSIS.md:29, :36): the banner testid is device-unreachable-banner (not the originally-proposed device-status-banner); the empty-state root keeps the empty-state-{variant} shape whose empty-archive literal is empty-state-empty-archive; 'your holocron is asleep' is 23 characters (the length oracle gate step 5 cites).
- Coordination flag for SHELL08-004: SPRINT.md gate step 7's prose names [data-testid="empty-archive"] while the merged literal is empty-state-empty-archive — the policy amendment must normalize to the merged literal (SPRINT.md itself defers the policy reconciliation to SHELL08-004). This task's contract follows the merge ruling.
- Verification honesty: this task's own runnable checks are build/bundle/source tier (real toolchain, no mocks, no injected DOM); the browser-tier proof of the asleep leg belongs to the locked flow specs (gate steps 4-6) and the step-8 human read, both SHELL08-004-owned and cited here, never edited. The unauthorized leg has no gated flow this sprint — its DOM-level facts (no-Retry exclusivity, /sign-in destination) are declared dark-within-task and are nextjs-reviewer MUST-PASS items over the actual component source.
- react-dom/server static-render was probed and rejected as a pinned verify command: the workspace's dual-React resolution makes renderToStaticMarkup fail on the Button's Base UI runtime (Invalid hook call) — build+grep over the real artifact is the honest alternative.
- Baseline for TC-1: storybook-static/index.json holds 147 entries at HEAD; the check pins the 5 named ids, not a total, so unrelated story churn cannot break it.
- TC-6 uses the web-scoped typecheck/lint — the root `pnpm run typecheck` excludes packages/web (SHELL07-010 handoff finding).
- write_allowed includes the three .stories.tsx files adjacent to the touched components: the story matrix IS this task's verification surface (dark_justification), and DeviceStatusIndicator.stories.tsx is required for AC-5's unauthorized story even though the stub's write_allowed line named only the component file — flagged as a transcription gap, not a scope widening.

**Dark justification:** The unauthorized sub-render is holdout-tier with no gated flow this sprint (SPRINT.md Deferred #4). It is story-verified with the exact oracle strings (the four-story matrix plus the capture/bundle checks in AC-2); procedure-level auth_failed IS exercised end-to-end by SHELL08-001's bff-005 lane (gate steps 1-2). Task-level dark count is 0 because the task's asleep contract is exercised by gate steps 4-6 and 8.

**Voice reference:** .spec/prds/web-client/tasks/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/DESIGN-009-the-withdrawn-state-as-a-designed-reader-state-two-tier-copy.md — the two-tier calm-copy precedent: state named plainly in the product's own typography, one muted supporting tier, token-only colour, reassurance over alarm. The parallel construction here: both muted tiers close 'Nothing has been lost.'

**Code pattern:**
- Classification seam: the union 'online'|'asleep'|'unauthorized' IS the contract; SHELL08-002 maps device.status outcomes into it (any non-401/403 failure → asleep, the umbrella; explicit 401/403 → unauthorized). Screens gate on deviceStatus !== 'online' — non-online renders the banner and suppresses rows, empty-states, and input surfaces (no stale cache on the data surface).
- The banner composes the DeviceStatusIndicator atom for its dot (the incumbent pattern at DeviceUnreachableBanner.tsx:22-26) — never reimplements it; the dot's class derives from the state: asleep→bg-muted-foreground, unauthorized→bg-destructive.
- Two-tier voice (DESIGN-009 precedent): state-naming lowercase primary in the banner's own scale, one muted text-ui-sm reassurance tier; both muted tiers close 'Nothing has been lost.' — deliberate parallel construction, reassurance over alarm. Keep the existing quiet strip chrome (border-border border-b bg-muted/50).
- Copy module shape: a typed const map keyed by 'asleep' | 'unauthorized' with primary/muted (+ the unauthorized action label) — exact shape is the implementer's; the contract is exactly one definition site and two component importers.
- EmptyState root: <Empty data-testid={`empty-state-${variant}`} data-variant={variant}> — Empty spreads props onto its root div natively (ui/empty.tsx:31-40), so no ui/ primitive edit is needed.
- Banner props: onRetry stays the asleep state's action; the unauthorized state ignores it (or the prop becomes state-conditional — implementer's choice, documented in the handoff); lastSeen stays optional and unfed.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DESIGN08-001",
 "tdd_mode": "skipped",
 "verification_policy": {
  "requires_tests": false,
  "requires_red_evidence": false,
  "requires_seeded_evidence": false
 },
 "fixtures": {
  "storybook_states": {
   "description": "The sprint-08 device-state story matrix rendered through the real Storybook 10 vite production build over the real components: the banner's four state-stories (asleep/unauthorized x library/chats), the indicator's unauthorized story, and EmptyState's unchanged five variants — produced by the real capture CLI, not by injected DOM.",
   "seed_method": "cli",
   "records": [
    "`cd packages/web && pnpm sandbox:capture` (storybook build --quiet --output-dir storybook-static) exits 0 and rewrites storybook-static/index.json — baseline at task start: 147 entries",
    "the banner's story set names the four-state matrix: molecules-deviceunreachablebanner--asleep-library / --asleep-chats / --unauthorized-library / --unauthorized-chats (superseding the incumbent state-less --chats / --library pair)",
    "the indicator's story set gains components-devicestatusindicator--unauthorized",
    "human-readable inspection available via `pnpm sandbox` (storybook dev on :6006)"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/web/components/molecules/DeviceUnreachableBanner.stories.tsx",
   "test_function": "AsleepLibrary / AsleepChats",
   "verify": [
    "cd packages/web && pnpm sandbox:capture → exit 0",
    "python3 -c \"import json; e=json.load(open('storybook-static/index.json'))['entries']; need=['molecules-deviceunreachablebanner--asleep-library','molecules-deviceunreachablebanner--asleep-chats','molecules-deviceunreachablebanner--unauthorized-library','molecules-deviceunreachablebanner--unauthorized-chats','components-devicestatusindicator--unauthorized']; print('missing:', [k for k in need if k not in e])\" → prints missing: []",
    "grep -r -c -F 'Everything here needs the device. Nothing has been lost.' packages/web/storybook-static → at least one storybook-static/*.js line with count >= 1",
    "grep -r -l -F 'device-retry' packages/web/storybook-static → at least one bundle path printed"
   ],
   "test_tier": "integration",
   "verification_service": "the real Storybook 10 vite production build (pnpm sandbox:capture) over the real components; e2e corroboration — SHELL08-004's packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts and empty-vs-unreachable.spec.ts assert this copy and the Retry control in real chromium against a real SIGTERM'd origin (gate steps 5-6)",
   "surface_policy": "n/a (component-contract story check, not a governed Playwright spec)",
   "scenario": {
    "primary": false,
    "test_tier": "integration",
    "tier": "visible",
    "topology": "single-node",
    "verification_service": "the real Storybook vite production build over the real banner component; the locked flow specs' chromium runs corroborate at e2e tier (SHELL08-004-owned, cited not owned)",
    "negative_control": {
     "would_fail_if": [
      "the two tiers collapse to the single hardcoded line the incumbent ships (a static one-string strip)",
      "the muted reassurance tier is dropped, leaving only 'your holocron is asleep' with an action",
      "the testid literals are renamed (e.g. the originally-proposed device-status-banner) so the amended surface policy and both flow specs find no product target",
      "the copy is paraphrased so the flow specs' and gate step 8's pinned literals no longer match"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "storybook_states",
      "action": {
       "actor": "user",
       "steps": [
        "run `pnpm sandbox:capture` in packages/web",
        "read storybook-static/index.json for the four banner state-story ids",
        "grep the built bundles for the asleep copy and testid literals"
       ]
      },
      "end_state": {
       "must_observe": [
        "index.json contains `molecules-deviceunreachablebanner--asleep-library` and `molecules-deviceunreachablebanner--asleep-chats`",
        "a built bundle contains the literal `your holocron is asleep`",
        "a built bundle contains the literal `Everything here needs the device. Nothing has been lost.`",
        "a built bundle contains the literal `device-retry`"
       ],
       "must_not_observe": [
        "0 state-matrix story ids in index.json (the incumbent names only --chats and --library with no state axis)",
        "the empty-archive string `The archive is empty` in any asleep story's render copy",
        "no muted tier at all in the asleep render"
       ]
      }
     }
    ]
   },
   "type": "acceptance_criterion",
   "description": "GIVEN the real Storybook production build over the sprint-08 banner, WHEN the banner renders state asleep in either variant (stories molecules-deviceunreachablebanner--asleep-library and --asleep-chats), THEN the primary tier reads exactly 'your holocron is asleep', the muted tier reads exactly 'Everything here needs the device. Nothing has been lost.', a control labelled exactly 'Retry' carries data-testid=\"device-retry\", and the banner root carries data-testid=\"device-unreachable-banner\" with data-state=\"asleep\" and data-variant=\"library\"|\"chats\".",
   "maps_to_ac": null
  },
  {
   "id": "AC-2",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/web/components/molecules/DeviceUnreachableBanner.stories.tsx",
   "test_function": "UnauthorizedLibrary / UnauthorizedChats",
   "verify": [
    "grep -r -l -F 'your holocron is asking you to sign in again' packages/web/storybook-static → at least one bundle path printed",
    "grep -r -l -F \"refused this browser's credentials\" packages/web/storybook-static → at least one bundle path printed",
    "grep -r -l -F 'device-sign-in' packages/web/storybook-static → at least one bundle path printed",
    "pnpm --filter @holocron/web run typecheck → exit 0 (the union widening compiles)"
   ],
   "test_tier": "integration",
   "verification_service": "the real Storybook vite production build over the real banner component; DOM-level exclusivity (no Retry control in this state) is review-verified against the component source by nextjs-reviewer — no gated flow exists for this state this sprint (declared dark within the task)",
   "surface_policy": "n/a (component-contract story check, not a governed Playwright spec)",
   "scenario": {
    "primary": false,
    "test_tier": "integration",
    "tier": "visible",
    "topology": "single-node",
    "verification_service": "the real Storybook vite production build; this state's browser-tier absence this sprint is the declared holdout (SPRINT.md Deferred #4), with procedure-level auth_failed exercised by SHELL08-001's bff-005 lane",
    "negative_control": {
     "would_fail_if": [
      "a single reused string renders for every failure — the asleep wording 'your holocron is asleep' shown on an auth failure, the exact defect this matrix exists to prevent",
      "the Retry control is reused across both states, offering a no-op retry to a browser whose credentials were refused",
      "the sign-in action is stubbed to a non-navigating button, leaving the refused browser no path back in",
      "the copy is hardcoded in the component instead of the module, recreating the duplication AC-3 removes"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "storybook_states",
      "action": {
       "actor": "user",
       "steps": [
        "run `pnpm sandbox:capture` in packages/web",
        "grep the built bundles for the unauthorized copy and action literals",
        "reviewer reads the banner's state branch: Retry bound to asleep only"
       ]
      },
      "end_state": {
       "must_observe": [
        "a built bundle contains the literal `your holocron is asking you to sign in again`",
        "a built bundle contains the literal `The device is awake, but it refused this browser's credentials. Nothing has been lost.`",
        "a built bundle contains the literal `device-sign-in`",
        "the unauthorized action's destination is the route `/sign-in`"
       ],
       "must_not_observe": [
        "no Retry control in the unauthorized render (review-verified: the Retry branch is asleep-only)",
        "the asleep primary `your holocron is asleep` reused for the auth-failed state",
        "an empty action row (0 actions in this state)"
       ]
      }
     }
    ]
   },
   "type": "acceptance_criterion",
   "description": "GIVEN the same real production build, WHEN the banner renders state unauthorized (stories --unauthorized-library and --unauthorized-chats), THEN the primary tier reads exactly 'your holocron is asking you to sign in again', the muted tier reads exactly 'The device is awake, but it refused this browser's credentials. Nothing has been lost.', the banner root carries data-state=\"unauthorized\", and the render's single action is labelled exactly 'Sign in again' with data-testid=\"device-sign-in\" navigating to /sign-in — with NO Retry control and no device-retry testid anywhere in that state's render.",
   "maps_to_ac": null
  },
  {
   "id": "AC-3",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/web/lib/device-status-copy.ts",
   "test_function": "single-source import graph",
   "verify": [
    "grep -rn -F 'your holocron is asleep' packages/web/components packages/web/app → no output (grep exits 1 — zero hardcoded copies)",
    "grep -rn -F 'your holocron is asleep' packages/web/lib/device-status-copy.ts → exactly 1 line",
    "grep -rln -F 'device-status-copy' packages/web/components packages/web/app → prints both components/molecules/DeviceUnreachableBanner.tsx and components/molecules/EmptyState.tsx (2 paths)",
    "grep -rn -F 'Everything here needs the device. Nothing has been lost.' packages/web/lib/device-status-copy.ts → exactly 1 line"
   ],
   "test_tier": "integration",
   "verification_service": "real source-tree greps plus the real vite build (the AC-1 capture fails to compile a broken import) over the real component tree",
   "surface_policy": "n/a (component-contract story check, not a governed Playwright spec)",
   "scenario": {
    "primary": false,
    "test_tier": "integration",
    "tier": "visible",
    "topology": "single-node",
    "verification_service": "real source greps over the real component tree plus the real Storybook vite build compiling the import graph",
    "negative_control": {
     "would_fail_if": [
      "the strings stay hardcoded in the two components (the incumbent duplication — today's two definition sites)",
      "only one consumer is rewired, so changing the module changes the banner but leaves the public-reader error page on the old hardcoded copy (an unchanged duplicate)",
      "a second copy of the string is pasted into a story or screen as a convenience literal, recreating the drift the module exists to remove"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "storybook_states",
      "action": {
       "actor": "user",
       "steps": [
        "grep production source for the asleep literals",
        "grep the module for its definition sites",
        "grep for the module's importers"
       ]
      },
      "end_state": {
       "must_observe": [
        "grep over components/ and app/ for `your holocron is asleep` prints `0` matching lines",
        "grep over lib/device-status-copy.ts prints exactly `1` definition line",
        "the importer grep prints exactly the `2` paths DeviceUnreachableBanner.tsx and EmptyState.tsx"
       ],
       "must_not_observe": [
        "0 importers of the copy module (an orphaned single source)",
        "hardcoded copies left in components/ or app/ (an empty result is required there)"
       ]
      }
     }
    ]
   },
   "type": "acceptance_criterion",
   "description": "GIVEN lib/device-status-copy.ts exists as the one definition site for the device-state copy, WHEN production source under packages/web/components and packages/web/app is searched for the asleep literals, THEN zero hardcoded copies remain (RED today: DeviceUnreachableBanner.tsx:23 and EmptyState.tsx:50 both hardcode 'your holocron is asleep') and both DeviceUnreachableBanner and EmptyState import from @/lib/device-status-copy — so one edit to the module changes the banner, the operator EmptyState, and the public-reader error page (app/(public)/d/[token]/error.tsx:27) together.",
   "maps_to_ac": null
  },
  {
   "id": "AC-4",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/web/components/molecules/EmptyState.stories.tsx",
   "test_function": "EmptyArchive",
   "verify": [
    "grep -rn -F 'The archive is empty' packages/web/components packages/web/app --include='*.tsx' → exactly 1 line (components/molecules/EmptyState.tsx)",
    "grep -n -F 'empty-state-' packages/web/components/molecules/EmptyState.tsx → prints the root testid line",
    "grep -n -F 'actionLabel && onAction' packages/web/components/molecules/EmptyState.tsx → prints the gating line",
    "grep -r -l -F 'empty-state-' packages/web/storybook-static → at least one bundle path printed (the prefix ships in the built artifact)"
   ],
   "test_tier": "integration",
   "verification_service": "real source and built-bundle greps over the real EmptyState; e2e corroboration — SHELL08-004's empty-vs-unreachable.spec.ts run A (gate step 4) records copyA='The archive is empty', retryControlCount=0, bannerAbsent=true in real chromium over a real empty-seeded archive",
   "surface_policy": "n/a (component-contract story check, not a governed Playwright spec)",
   "scenario": {
    "primary": false,
    "test_tier": "integration",
    "tier": "visible",
    "topology": "single-node",
    "verification_service": "real source and built-bundle greps; gate step 4's run-A chromium artifact is the empty-archive render's e2e proof (cited, SHELL08-004-owned)",
    "negative_control": {
     "would_fail_if": [
      "the root testid is renamed away from the merge-ruled empty-state-empty-archive literal (e.g. the bare 'empty-archive' or a generic 'empty-state'), so the amended policy's product target finds nothing",
      "a Retry control renders without onAction (the empty archive offering a device retry it cannot perform)",
      "the empty-archive copy drifts from the deck-transcribed literal, breaking run A's copyA oracle"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "storybook_states",
      "action": {
       "actor": "user",
       "steps": [
        "grep EmptyState.tsx for the empty-archive literal, the root testid, and the action gating",
        "grep the built bundles for the testid prefix"
       ]
      },
      "end_state": {
       "must_observe": [
        "exactly `1` source line contains `The archive is empty` (EmptyState.tsx)",
        "the root testid template reads `empty-state-${variant}` so the empty-archive literal is `empty-state-empty-archive`",
        "a built bundle contains the literal `empty-state-`",
        "the action gate still reads `actionLabel && onAction`"
       ],
       "must_not_observe": [
        "0 matching lines for the empty-archive literal (copy deleted instead of kept)",
        "no root testid on the Empty root",
        "an action control in the no-onAction render (the gate left empty)"
       ]
      }
     }
    ]
   },
   "type": "acceptance_criterion",
   "description": "GIVEN EmptyState variant empty-archive rendered without onAction, WHEN it renders, THEN the root carries data-testid=\"empty-state-empty-archive\" (the empty-state-{variant} shape) with data-variant=\"empty-archive\", the title reads exactly 'The archive is empty' with description 'Dispatch a run and it will land here.', and no action control renders (the existing actionLabel && onAction gating at EmptyState.tsx:90-96 holds).",
   "maps_to_ac": null
  },
  {
   "id": "AC-5",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/web/components/DeviceStatusIndicator.stories.tsx",
   "test_function": "Unauthorized",
   "verify": [
    "grep -n -F 'bg-destructive' packages/web/components/DeviceStatusIndicator.tsx → prints the dot's class line",
    "grep -n -F 'bg-muted-foreground' packages/web/components/DeviceStatusIndicator.tsx → prints the asleep dot line",
    "python3 -c \"import json; e=json.load(open('packages/web/storybook-static/index.json'))['entries']; print('components-devicestatusindicator--unauthorized' in e)\" → prints True",
    "grep -r -l -F 'bg-destructive' packages/web/storybook-static → at least one bundle path printed"
   ],
   "test_tier": "integration",
   "verification_service": "real source greps over the real indicator component plus the real Storybook build indexing and shipping the unauthorized story and its token classes",
   "surface_policy": "n/a (component-contract story check, not a governed Playwright spec)",
   "scenario": {
    "primary": false,
    "test_tier": "integration",
    "tier": "visible",
    "topology": "single-node",
    "verification_service": "the real indicator component's token classes and the real Storybook production build carrying them",
    "negative_control": {
     "would_fail_if": [
      "the unauthorized state reuses the asleep dot's muted class, erasing the one chromatic signal that separates refused-credentials from a sleeping device (a wrong constant)",
      "a hardcoded hex literal replaces the token classes, breaking the CONSTITUTION token rule",
      "the union is not widened, so the typecheck fails on SHELL08-002's unauthorized feed (a static two-value union)"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "storybook_states",
      "action": {
       "actor": "user",
       "steps": [
        "read the indicator's dot class branch",
        "run the capture and confirm the unauthorized story is indexed"
       ]
      },
      "end_state": {
       "must_observe": [
        "DeviceStatusIndicator.tsx contains the literal `bg-destructive` bound to the unauthorized status",
        "DeviceStatusIndicator.tsx retains `bg-muted-foreground` for asleep and `bg-success` for online",
        "index.json contains `components-devicestatusindicator--unauthorized` (prints True)"
       ],
       "must_not_observe": [
        "0 occurrences of `bg-destructive` in the indicator (no destructive branch)",
        "a raw hex literal in the dot's className",
        "no unauthorized story indexed (an empty story set for the new state)"
       ]
      }
     }
    ]
   },
   "type": "acceptance_criterion",
   "description": "GIVEN DeviceStatusIndicator's status union gains 'unauthorized', WHEN the asleep and unauthorized stories render (components-devicestatusindicator--asleep, --unauthorized), THEN the asleep dot keeps the quiet bg-muted-foreground class, the unauthorized dot resolves bg-destructive, and online stays bg-success — colour expressed only through these token classes.",
   "maps_to_ac": null
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "The capture exits 0 and index.json gains all 5 pinned story ids (4 banner matrix + 1 indicator).",
   "maps_to_ac": "AC-1, AC-2, AC-5",
   "verify": "bun test packages/web/e2e/sprint-08/design08-001-render-contract.test.mjs -t \"DESIGN08-001 TC-1\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The built bundles carry the asleep two-tier copy and the device-retry testid literal.",
   "maps_to_ac": "AC-1",
   "verify": "bun test packages/web/e2e/sprint-08/design08-001-render-contract.test.mjs -t \"DESIGN08-001 TC-2\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The built bundles carry the unauthorized copy and the device-sign-in literal; the Retry branch is asleep-only in source (review-verified where grep cannot decide DOM exclusivity).",
   "maps_to_ac": "AC-2",
   "verify": "bun test packages/web/e2e/sprint-08/design08-001-render-contract.test.mjs -t \"DESIGN08-001 TC-3\""
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "Single-source: 0 hardcoded asleep literals under components/ and app/, exactly 1 definition in lib/device-status-copy.ts, exactly the 2 expected importers.",
   "maps_to_ac": "AC-3",
   "verify": "bun test packages/web/e2e/sprint-08/design08-001-render-contract.test.mjs -t \"DESIGN08-001 TC-4\""
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The empty-archive literal has exactly 1 source site, the root testid follows empty-state-{variant}, and the action gate still requires onAction.",
   "maps_to_ac": "AC-4",
   "verify": "bun test packages/web/e2e/sprint-08/design08-001-render-contract.test.mjs -t \"DESIGN08-001 TC-5\""
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "Web-scoped typecheck and lint are clean (the root `pnpm run typecheck` EXCLUDES packages/web — SHELL07-010 finding).",
   "maps_to_ac": "AC-2, AC-5",
   "verify": "bun test packages/web/e2e/sprint-08/design08-001-render-contract.test.mjs -t \"DESIGN08-001 TC-6\""
  }
 ]
}
-->

## Handoff

```json
{
  "task": "DESIGN08-001",
  "commit_sha": "9f005dfd5288625cc3c787044cf59063394f569b",
  "done": "Landed on kb-run-sprint/sprint-08-.../DESIGN08-001 and merged to main as 57d3df242c98ee8125ca499dc7a1f5d616362eac: lib/device-status-copy.ts as the single copy source, the two-state/two-tier DeviceUnreachableBanner with governed testids (device-unreachable-banner, device-retry asleep-only, device-sign-in -> /sign-in), DeviceStatusIndicator's union widened with unauthorized -> bg-destructive, EmptyState consuming the module with the empty-state-{variant} root testid, both screens gating on deviceStatus !== 'online', the 4-story banner matrix plus Unauthorized stories, and packages/web/e2e/sprint-08/design08-001-render-contract.test.mjs (TC-1..TC-6, 14/14 green) with RED/GREEN evidence under .tmp/DESIGN08-001/cycle-1/.",
  "deviations": [
    "The banner's prop is a required status: DeviceFailureState with onRetry now optional (task CODE PATTERN explicitly left this to the implementer) at packages/web/components/molecules/DeviceUnreachableBanner.tsx:11-20.",
    "ChatsScreen now mounts the banner on every non-online state instead of requiring onRetryDevice to be present first (packages/web/components/screens/ChatsScreen.tsx:118-126), because the unauthorized render must appear without a retry handler.",
    "Screens keep inline 'online' | 'asleep' | 'unauthorized' literals and pass status={deviceStatus === \"asleep\" ? \"asleep\" : \"unauthorized\"} (packages/web/components/screens/LibraryScreen.tsx:100-106) rather than importing the copy module, because AC-3's verify pins the importer grep at exactly 2 paths.",
    "DeviceStatusIndicator.stories' AsleepWithDetail deviceName literal changed from the product copy to 'holocron-01' (packages/web/components/DeviceStatusIndicator.stories.tsx:29-33), which AC-3's zero-literal grep forces even though the task notes call the file's write-allowance a transcription gap.",
    "EmptyState.stories' EmptyArchive renders without onAction (packages/web/components/molecules/EmptyState.stories.tsx:31-34) to demonstrate AC-4's no-action contract, where the incumbent passed a no-op handler.",
    "TC-6's lint leg asserts biome check over the in-scope file set instead of the package-wide script, because package-wide lint fails at HEAD for reasons outside the task's write scope (see findings)."
  ],
  "concerns": [
    "The merged tree still cannot run the verbatim fixture seed `cd packages/web && pnpm sandbox:capture` — it crashes on the vinext/cloudflare RSC chain in packages/web/vite.config.ts before any story code matters — so anything downstream that seeds storybook_states with the plain command will fail until the .storybook/main.ts viteFinal fix lands.",
    "The green capture was produced with vite.config.ts out of the load path, which also drops the Tailwind v4 vite plugin from that build, so the storybook-static bundles carry correct DOM/copy/testids but are effectively unstyled — do not use this artifact for screenshot/golden verification, only for string/story-id greps.",
    "The unauthorized render's no-Retry exclusivity and /sign-in navigation are proven only by source-structural assertion (TC-3, packages/web/e2e/sprint-08/design08-001-render-contract.test.mjs:144-157) plus review — no browser has ever rendered that state, as declared dark in the task.",
    "Base UI's render-prop composition of Button with next/link (DeviceUnreachableBanner.tsx:66-73) is the repo's documented asChild adaptation but has only been exercised at build/bundle tier, not clicked in a browser."
  ],
  "findings": [
    "The task's baseline note 'storybook-static/index.json holds 147 entries at HEAD' masked a broken seed command: the plain `pnpm sandbox:capture` fails deterministically at HEAD in both the main checkout and the worktree, because storybook's builder-vite loads packages/web/vite.config.ts and the vinext + cloudflare RSC environment chain crashes the client-only build at @vitejs/plugin-rsc assets-manifest generateBundle (`Object.values(undefined)` — manager.bundles['rsc'] is never built by storybook); dependency versions were verified identical in both checkouts, and the same build exits 0 with vite.config.ts absent, so the 147-entry artifact was produced under conditions that no longer (or never verifiably) held.",
    "packages/web/.storybook/main.ts has no viteFinal, so any project-level vite plugin (vinext, cloudflare, tailwindcss) silently rides into every storybook build — one-line fix, big blast radius, nobody knew.",
    "The repo's /sign-in route exists at app/(auth)/sign-in/page.tsx, so the unauthorized action's destination is a real served route, not a stub.",
    "Running lint via `pnpm run lint` / `pnpm exec biome` in an agent shell can emit bogus wrapped output ('ESLint output (JSON parse failed)'); invoking the hoisted binary directly (node_modules/.bin/biome from the repo root) is the reliable path.",
    "Package-wide `pnpm --filter @holocron/web run lint` was already red at HEAD on 13 findings across scripts/*.mjs, e2e/sprint-04/06 landed evidence tests, components/ui primitives, and styles/tokens.css — no web task gated on it since those files landed."
  ],
  "scope_impact": [
    {"target": "SHELL08-002", "found": "The render contract consumes a three-value deviceStatus union on the screens and a status prop on the banner, fed by the classification seam (any non-401/403 -> asleep, explicit 401/403 -> unauthorized).", "change": "When wiring device.status outcomes into the screens, map outcomes to the union at the page/wiring layer and keep the screens' inline literals; widening the union again means re-editing LibraryScreen.tsx and ChatsScreen.tsx (they cannot import the type from the copy module without breaking AC-3's exactly-2-importers grep)."},
    {"target": "SHELL08-004", "found": "Gate steps that seed the storybook_states fixture with `cd packages/web && pnpm sandbox:capture` will crash at HEAD (plugin-rsc assets-manifest TypeError), and SPRINT.md gate step 7's prose still names [data-testid=\"empty-archive\"] while the merged literal is empty-state-empty-archive.", "change": "Before the gate runs, land the out-of-scope one-liner (packages/web/.storybook/main.ts viteFinal — or builder options viteConfigPath — keeping the vinext/cloudflare RSC chain out of storybook's client build, per .tmp/DESIGN08-001/cycle-1/green/00-CAPTURE-DIAGNOSTICS.md) and finish the already-flagged step-7 literal normalization."},
    {"target": "ROADMAP", "found": "Two standing infrastructure debts surfaced by this task: the storybook seed-command break above, and 13 pre-existing biome findings (scripts/*.mjs, e2e/sprint-04/06 evidence tests, components/ui/sidebar.tsx:85, components/ui/scroll-area.tsx:4, components/ui/ai-elements/prompt-input.tsx:320/354/736/1073/1076, styles/tokens.css:449-452) that keep `pnpm --filter @holocron/web lint` red for every web task.", "change": "Dispatch a small infra task for the .storybook viteFinal fix, and a separate lint-hygiene task with an explicit policy for landed evidence test files and the CONSTITUTION tokens.css (format-only fixes, no rewrites of recorded evidence)."}
  ],
  "feedback": [
    "The task's success state and AC-1 hinge on a build command whose exit status was never validated at HEAD — record the verbatim verify command's actual exit code in the task at planning time, because 'baseline index.json holds 147 entries at HEAD' described a stale artifact, not a working command.",
    "AC verify greps over packages/web/storybook-static fail with a bare grep error in any fresh checkout; the AC list should restate the fixture's 'seed first' requirement instead of leaving it only in the REQUIREMENT-CONTRACT JSON.",
    "AC-3's exactly-2-importers grep silently forbids screens importing the union type from the copy module; write that intent into CODE PATTERN so implementers don't burn a typecheck cycle discovering it.",
    "TC-6's 'web-scoped lint clean' was unachievable as written because package-wide lint was already red; validate each TC against HEAD before publication the same way scenario validators check the ACs."
  ]
}
```
