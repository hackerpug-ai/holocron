# DOOR-017 — Run the client-access journey on the CLI lane and add the lane to the per-PR workflow

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Sequence: 1 · Wave: H
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 2 · TYPE: INFRA · PRIORITY: P1
> Status: ✅ Completed

Commit: ff0a9f1d09a0f779f3caf215b275a4a6c085179b
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** Each CLI flow proves one command. Nothing proves the whole arc on one door in one run: a Fulcrum-scoped key issued, used, seen in the list with its real last-used time, revoked, refused by name, and shown as revoked.

**Why it matters.** J-CLIENT-ACCESS is the sprint's one journey and CAP-KEY-01 names this reference flow as its proof. It is also the first place a real `last_used_at` reaches the `list` table.

**Current.** At HEAD 4f6ff66ec no `clients` command and no archive Worker exist. `.github/workflows/archive-door.yml` does not exist until DOOR-023 writes it.

**Desired.** One test, named `J-CLIENT-ACCESS`, walks the arc after integration. The per-PR workflow runs `pnpm test:cli` after the door contract job.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: follow the five implementation steps below as written; they are the record
- MUST: title the one test `J-CLIENT-ACCESS` and run it only with the locked journey `run_cmd`
- NEVER: restart the door between calls, write or change a client row by SQL, mock a call, or skip the test
- NEVER: set a Cloudflare credential or `HOLO_CLI_TARGET` in the per-PR step
- NEVER: edit a file under `packages/platform/**`, `packages/archive/src/**` or `packages/archive/tests/harness/**`: a failing leg goes back to the task that owns it
- STRICTLY: every action in the workflow is pinned by commit SHA, as `.github/workflows/ci-fast.yml` does
- STRICTLY: the RED capture comes from a checkout where `bin/holo clients list` still exits 2

## SPECIFICATION

**Objective:** Prove the client-access journey end to end after integration, and run the CLI lane on every pull request.

**Success state:** The locked journey `run_cmd` exits 0 with 1 test passed. The first `list` shows `journey-fulcrum` with MAY `read, deliver research` and a UTC last-used time within 2 minutes of its call; after the revoke the replay gets HTTP 401 `KEY_REVOKED` naming `journey-fulcrum` in under 60 seconds while `journey-reader` gets HTTP 200. The `archive-door` workflow shows the `cli` step green.

**Why required:** J-CLIENT-ACCESS cannot run without it: this task writes the journey's one post-integration test file and is its `owner_task_id`. It also puts `pnpm test:cli` in the per-PR workflow, so FLOW-CLIENT01-issue-secret-once, FLOW-CLIENT01-list-clients, FLOW-CLIENT01-revoke-one-alone and FLOW-CLIENT01-revoke-propagation-bound run on every pull request.

**Implementation steps**

1. Create `packages/archive/tests/sprint-01/cli-client-access-journey.test.ts` with one test named `J-CLIENT-ACCESS`. It walks reference flow 4 through `bin/holo` and the door on `wrangler dev`, both on one run-scoped state directory: issue `journey-fulcrum` with `archive:read,research:operate`, issue `journey-reader` with `archive:read`, call the door once with the Fulcrum key, list, revoke `journey-fulcrum`, replay its key at once, call the door with the reader key, list again.
2. Start the door with `startDoor({ persistTo })` from DOOR-016's `packages/archive/tests/harness/door-harness.ts` and pass the `persistTo` it returns to `holo(…)` from `packages/archive/tests/harness/holo-cli.ts`. Call `stop` in `afterAll`. Do not restart the door between calls.
3. Assert every value in the journey scenario's `must_observe` and `must_not_observe` lists; compare the LAST USED time and both dates against the UTC clock read inside the test.
4. Add a `cli` step to `.github/workflows/archive-door.yml`, after the door contract job DOOR-023 wrote: set up bun, then run `pnpm test:cli`. Pin each action by commit SHA, as `.github/workflows/ci-fast.yml` does. The step sets no Cloudflare credential and does not set `HOLO_CLI_TARGET`, so `preview-*.test.ts` is not collected per pull request.
5. Capture the journey's RED proof with `run_flow.py --expect red` on a checkout where `bin/holo clients list` still exits 2, then its GREEN play on the integrated branch.

**Dark work:** A journey test and a CI step are not a product surface in this PRD, so no gate step can run them. Gate steps 4, 26 to 29 and 33 walk the same lifecycle by hand.

**Journey proof (post-integration, owned by this task)**

| Field | Value |
|---|---|
| flow_ref | `J-CLIENT-ACCESS` |
| phase | `post-integration` |
| owner_task_id | `DOOR-017` |
| test_file | `packages/archive/tests/sprint-01/cli-client-access-journey.test.ts` |
| test_function | `J-CLIENT-ACCESS` |
| verify | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-client-access-journey.test.ts -t J-CLIENT-ACCESS` |
| test_tier | `e2e` |
| verification_service | the real `holo` binary, the real wrangler 4.127.1 binary, and the archive Worker on `wrangler dev` (workerd) sharing one run-scoped local D1 state directory with the CLI |
| surface_policy | `.spec/e2e-policy/operator-cli-surface.json` |

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **fresh_door_and_archive** (cli): the archive door running on `wrangler dev` over a fresh run-scoped local state directory with migration 0001 applied and no client issued; the journey case carries the same start state inline
  - `client_keys` holds 0 rows
  - a `tools/list` request with no key answers HTTP 401

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — one operator issues, watches and ends one client's access on one running door

**GIVEN** the door running on `wrangler dev` over a fresh run-scoped local archive with no client issued  
**WHEN** the operator issues `journey-fulcrum` (archive:read,research:operate) and `journey-reader` (archive:read), calls the door once with the Fulcrum key, lists, revokes `journey-fulcrum`, replays its key at once, calls the door with the reader key, and lists again  
**THEN** the Fulcrum issue prints exactly 1 `secret:` line; the first Fulcrum call gets HTTP 200; the first `list` shows `journey-fulcrum` with MAY `read, deliver research` and a LAST USED UTC time within 2 minutes of that call, and `journey-reader` with LAST USED `never`; revoke prints `revoked journey-fulcrum <YYYY-MM-DD> UTC` with the current UTC date; the replay gets HTTP 401 `KEY_REVOKED` naming `journey-fulcrum` and that date, less than 60 seconds after the revoke; the reader key gets HTTP 200 in the same minute; the second `list` shows that date under REVOKED on the `journey-fulcrum` row only

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/cli-client-access-journey.test.ts` |
| Test function | `J-CLIENT-ACCESS` |
| Tier | `e2e` |
| Verification service | the real `holo` binary, the real wrangler 4.127.1 binary, and the archive Worker on `wrangler dev` (workerd) sharing one run-scoped local D1 state directory with the CLI |
| Surface policy | `.spec/e2e-policy/operator-cli-surface.json` |
| Verify | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-client-access-journey.test.ts -t J-CLIENT-ACCESS` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real `holo` binary, the real wrangler 4.127.1 binary, and the archive Worker on `wrangler dev` (workerd) sharing one run-scoped local D1 state directory with the CLI
- **negative control** — would fail if:
  - the door does not persist `last_used_at`, so LAST USED stays `never` after a real call
  - `list` prints a static table
  - the door caches the key row, so the refusal is absent on the revoked key's next request
  - the door is disconnected from the state directory the CLI writes
- **evidence**: stdout, api_response (capture required: True)
- **build proof**: anything that proves one operator can issue, watch and end one client's access from the terminal while the door acts on each change at its next request
- **case 1** — start (inline, cli): the archive door running on `wrangler dev` over a fresh run-scoped local state directory with migration 0001 applied and no client issued · actor: cli_user
  - start record: `client_keys` holds 0 rows
  - start record: a `tools/list` request with no key answers HTTP 401
  - step: run `holo clients issue journey-fulcrum --scopes archive:read,research:operate --local`
  - step: run `holo clients issue journey-reader --scopes archive:read --local`
  - step: POST `tools/list` to the door once with the Fulcrum key
  - step: run `holo clients list --local`
  - step: run `holo clients revoke journey-fulcrum --local`
  - step: at once, with no door restart, replay the Fulcrum key, then POST `tools/list` with the reader key
  - step: run `holo clients list --local` again
  - must_observe: the Fulcrum issue prints exactly 1 `secret:` line
  - must_observe: the first Fulcrum call gets HTTP 200
  - must_observe: the first `list` shows `journey-fulcrum` with MAY `read, deliver research` and a LAST USED UTC time within 2 minutes of that call, and `journey-reader` with LAST USED `never`
  - must_observe: revoke prints `revoked journey-fulcrum <YYYY-MM-DD> UTC` with the current UTC date
  - must_observe: the replay gets HTTP 401 `KEY_REVOKED` naming `journey-fulcrum` and that date, less than 60 seconds after the revoke
  - must_observe: the reader key gets HTTP 200 in the same minute
  - must_observe: the second `list` shows that date under REVOKED on the `journey-fulcrum` row only
  - must_not_observe: LAST USED `never` on `journey-fulcrum` after its call
  - must_not_observe: HTTP 200 for the revoked key
  - must_not_observe: an empty table: 0 client rows
  - must_not_observe: either issued secret in a `list` output

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The `journey-fulcrum` row shows a LAST USED UTC time within 2 minutes of the call when the Fulcrum key was used once. | AC-1 | happy_path | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-client-access-journey.test.ts -t J-CLIENT-ACCESS` |
| TC-2 | The replay gets HTTP 401 `KEY_REVOKED` naming `journey-fulcrum` when it follows the revoke by less than 60 seconds. | AC-1 | happy_path | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-client-access-journey.test.ts -t J-CLIENT-ACCESS` |
| TC-3 | The reader key gets HTTP 200 when `journey-fulcrum` was revoked in the same minute. | AC-1 | happy_path | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-client-access-journey.test.ts -t J-CLIENT-ACCESS` |

## READING LIST (canonical pattern first)

- .spec/scenarios/journeys/J-CLIENT-ACCESS.scenario.md :1-14 — the locked journey this task owns
- .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/human-flows.json :86-108 — the journey's frozen test, run_cmd, artifact, red_proof and policies
- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md :63-64 — reference flow 4: issue, use once, revoke, replay, list with last_used_at
- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md :92-97 — per-PR lanes: the CLI suite runs on every pull request
- .github/workflows/ci-fast.yml :49-76 — canonical pattern: SHA-pinned checkout, setup-bun and pnpm setup
- .spec/e2e-policy/operator-cli-surface.json :1-35 — the driver and product-target patterns the journey test must match
- .spec/prds/archive-fulcrum-split/ROADMAP.md :125-132 — gate steps 26 to 29 and 33, which walk the same arc by hand

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/tests/sprint-01/cli-client-access-journey.test.ts (NEW)
- .github/workflows/archive-door.yml (MODIFY)

**WRITE-PROHIBITED**

- packages/platform/** and packages/archive/src/** — a failing leg goes back to its owner
- packages/archive/tests/harness/** — DOOR-016's and CLI-102's
- packages/archive/tests/sprint-01/* other than this task's journey test
- .spec/e2e-policy/** and the sprint's human-flows.json
- any workflow file other than `.github/workflows/archive-door.yml`

## CAPABILITY CHAIN

- **touches**: CAP-KEY-01
- **prd**: 11-e2e-testing.md (reference flow 4; CI lanes), UC-CLIENT-01, J-CLIENT-ACCESS, T-CLIENT-001
- **provide**: the post-integration proof of J-CLIENT-ACCESS: issue, use, list, revoke, replay, list
- **provide**: `pnpm test:cli` as a step of the per-PR workflow `.github/workflows/archive-door.yml`
- **consume**: `holo clients issue`, `list` and `revoke` (DOOR-007, CLI-101, DOOR-008)
- **consume**: key resolution and `last_used_at` at the door (DOOR-005)
- **consume**: `createLocalArchive()` and `startDoor({ persistTo })` (DOOR-016); `holo()` and the lane config (CLI-102)
- **consume**: the per-PR workflow file and its door contract job (DOOR-023)
- **boundary_contract**: the CLI and the door share one run-scoped local state directory
- **boundary_contract**: the door is never restarted between calls to make the journey pass
- **boundary_contract**: retries pinned to 0
- **boundary_contract**: the per-PR step sets no Cloudflare credential and does not set `HOLO_CLI_TARGET`

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md (reference flow 4; CI lanes)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md (CAP-KEY-01: proof is the CLI reference flow)
- .tmp/kb-sprint-tasks-plan/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone-round/notes.md (fusion rulings F4 and F5)

**Interaction notes**

- DOOR CALL: the same `tools/list` POST DOOR-008's flows send; read the status and, on a 401, the JSON body.
- LAST USED: `list` prints `YYYY-MM-DD HH:MM UTC` (CLI-101). Parse it and compare with the UTC time the test read just before the door call; allow 2 minutes.
- WORKFLOW: add the step after the door contract job DOOR-023 wrote. The door proofs already need bun for `bin/holo`; set it up the same way in this step's job.
- COLLECTION: without `HOLO_CLI_TARGET=preview` the lane config collects no `preview-*.test.ts`, so the step needs no credential.

**Pattern:**

```yaml
      - name: CLI lane (holo clients against wrangler dev and local D1)
        run: pnpm test:cli
```

**Pattern source:** `.github/workflows/ci-fast.yml:49-76`

**Anti-pattern:** a second door boot helper; a sleep in place of reading the door's answer; asserting `never` for the used key; `continue-on-error` on the CI step; an unpinned action; running `preview-*.test.ts` per pull request.

## AGENT INSTRUCTIONS (TDD Flow)

This task lands after DOOR-008, so the journey test passes on arrival. Capture its RED first, with `run_flow.py --expect red`, on a worktree at a commit where `bin/holo clients list` still exits 2. Then run the locked `run_cmd` on the integrated branch for GREEN. If a leg fails, report it against the task that owns that leg; do not edit product code or weaken an assertion. Add the workflow step last and confirm the pull request run shows it green.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (checkout without `holo clients`) | `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone --flow J-CLIENT-ACCESS --expect red` | the run fails and the capture is saved as `.tmp/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/e2e-evidence/J-CLIENT-ACCESS.red.log`, ending with a `@@GATE-EXIT=<n>@@` trailer whose n is not 0 |
| GREEN (AC-1, locked journey run_cmd) | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-client-access-journey.test.ts -t J-CLIENT-ACCESS` | exit 0 with 1 test passed, on the integrated branch |
| journey play with governed lints | `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone --flow J-CLIENT-ACCESS` | exit 0: surface and cold-boot lints pass |
| lane | `pnpm test:cli` | exit 0; the file list includes `cli-client-access-journey.test.ts`, `cli-issue-secret-once.test.ts`, `cli-list-clients.test.ts`, `cli-revoke-one-alone.test.ts` and `cli-revoke-propagation-bound.test.ts` |
| per-PR workflow | `gh run list --workflow archive-door.yml --limit 1` | the pull request's run shows the door contract job and the `cli` step green, and the file passes the repository's actionlint job |
| no leftover door | `pgrep -f 'wrangler dev'` | lists no process the test started |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/tests/sprint-01/cli-client-access-journey.test.ts` | exit 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: The journey drives the CLI that mastra-implementer builds, on the lane CLI-102 provides. CAP-KEY-01's proof is this reference flow.

## EVIDENCE GATES

- the journey's RED capture and GREEN evidence under `.tmp/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/e2e-evidence/`
- the two `list` outputs and the three door responses from the GREEN run
- the URL of the green `archive-door` workflow run
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- The journey runs the real CLI and the real Worker on one shared local D1, in one test, with no door restart
- The used key's LAST USED is a real UTC time, and the revoked key's refusal names the client and the date
- The workflow step is SHA-pinned, sets no credential, and is green on the pull request

## DEPENDENCIES

- Depends on: DOOR-005, DOOR-008, DOOR-016, DOOR-023
- Blocks: DOOR-018

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

This is the fused record: it depends on DOOR-023, which creates the workflow file and its door contract job (ruling F5), and it boots the door with DOOR-016's `startDoor()` (ruling F4). The unauthorized-management negatives moved to DOOR-007; DOOR-018's preview leg runs them with `HOLO_CLI_TARGET=preview pnpm test:cli`. The journey record in `journey_proofs` and AC-1 name the same test, test function and command; AC-1 is this task's own proof (`flow_ref` null), and the journey binding lives only in `journey_proofs`.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DOOR-017",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "fresh_door_and_archive": {
   "description": "the archive door running on `wrangler dev` over a fresh run-scoped local state directory with migration 0001 applied and no client issued; the journey case carries the same start state inline",
   "seed_method": "cli",
   "records": [
    "`client_keys` holds 0 rows",
    "a `tools/list` request with no key answers HTTP 401"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the door running on `wrangler dev` over a fresh run-scoped local archive with no client issued WHEN the operator issues `journey-fulcrum` (archive:read,research:operate) and `journey-reader` (archive:read), calls the door once with the Fulcrum key, lists, revokes `journey-fulcrum`, replays its key at once, calls the door with the reader key, and lists again THEN the Fulcrum issue prints exactly 1 `secret:` line; the first Fulcrum call gets HTTP 200; the first `list` shows `journey-fulcrum` with MAY `read, deliver research` and a LAST USED UTC time within 2 minutes of that call, and `journey-reader` with LAST USED `never`; revoke prints `revoked journey-fulcrum <YYYY-MM-DD> UTC` with the current UTC date; the replay gets HTTP 401 `KEY_REVOKED` naming `journey-fulcrum` and that date, less than 60 seconds after the revoke; the reader key gets HTTP 200 in the same minute; the second `list` shows that date under REVOKED on the `journey-fulcrum` row only",
   "maps_to_ac": null,
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/cli-client-access-journey.test.ts",
   "test_function": "J-CLIENT-ACCESS",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-client-access-journey.test.ts -t J-CLIENT-ACCESS",
   "test_tier": "e2e",
   "verification_service": "the real `holo` binary, the real wrangler 4.127.1 binary, and the archive Worker on `wrangler dev` (workerd) sharing one run-scoped local D1 state directory with the CLI",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-cli-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real `holo` binary, the real wrangler 4.127.1 binary, and the archive Worker on `wrangler dev` (workerd) sharing one run-scoped local D1 state directory with the CLI",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the door does not persist `last_used_at`, so LAST USED stays `never` after a real call",
      "`list` prints a static table",
      "the door caches the key row, so the refusal is absent on the revoked key's next request",
      "the door is disconnected from the state directory the CLI writes"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "api_response"
     ],
     "examples": [
      "stdout of the two issues, the two lists and the revoke",
      "the three HTTP responses the door returned"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves one operator can issue, watch and end one client's access from the terminal while the door acts on each change at its next request",
     "examples": [
      "`holo clients issue`, `list` and `revoke` writing and reading D1 through wrangler",
      "the Worker resolving the key row and writing `last_used_at` on every admitted call"
     ]
    },
    "cases": [
     {
      "start_state": {
       "description": "the archive door running on `wrangler dev` over a fresh run-scoped local state directory with migration 0001 applied and no client issued",
       "seed_method": "cli",
       "records": [
        "`client_keys` holds 0 rows",
        "a `tools/list` request with no key answers HTTP 401"
       ]
      },
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `holo clients issue journey-fulcrum --scopes archive:read,research:operate --local`",
        "run `holo clients issue journey-reader --scopes archive:read --local`",
        "POST `tools/list` to the door once with the Fulcrum key",
        "run `holo clients list --local`",
        "run `holo clients revoke journey-fulcrum --local`",
        "at once, with no door restart, replay the Fulcrum key, then POST `tools/list` with the reader key",
        "run `holo clients list --local` again"
       ]
      },
      "end_state": {
       "must_observe": [
        "the Fulcrum issue prints exactly 1 `secret:` line",
        "the first Fulcrum call gets HTTP 200",
        "the first `list` shows `journey-fulcrum` with MAY `read, deliver research` and a LAST USED UTC time within 2 minutes of that call, and `journey-reader` with LAST USED `never`",
        "revoke prints `revoked journey-fulcrum <YYYY-MM-DD> UTC` with the current UTC date",
        "the replay gets HTTP 401 `KEY_REVOKED` naming `journey-fulcrum` and that date, less than 60 seconds after the revoke",
        "the reader key gets HTTP 200 in the same minute",
        "the second `list` shows that date under REVOKED on the `journey-fulcrum` row only"
       ],
       "must_not_observe": [
        "LAST USED `never` on `journey-fulcrum` after its call",
        "HTTP 200 for the revoked key",
        "an empty table: 0 client rows",
        "either issued secret in a `list` output"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "The `journey-fulcrum` row shows a LAST USED UTC time within 2 minutes of the call when the Fulcrum key was used once.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-client-access-journey.test.ts -t J-CLIENT-ACCESS"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The replay gets HTTP 401 `KEY_REVOKED` naming `journey-fulcrum` when it follows the revoke by less than 60 seconds.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-client-access-journey.test.ts -t J-CLIENT-ACCESS"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The reader key gets HTTP 200 when `journey-fulcrum` was revoked in the same minute.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-client-access-journey.test.ts -t J-CLIENT-ACCESS"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/tests/sprint-01/cli-client-access-journey.test.ts",
   ".github/workflows/archive-door.yml"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "DOOR-017",
  "commit_sha": "ff0a9f1d09a0f779f3caf215b275a4a6c085179b",
  "done": "Added packages/archive/tests/sprint-01/cli-client-access-journey.test.ts (J-CLIENT-ACCESS): one door booted once on a run-scoped local D1 served issue, use with a real last_used_at, revoke, a 401 KEY_REVOKED naming the client and the date within 60 s, the other client still admitted, and a second list showing the revoked date on that row only; and added the cli job to .github/workflows/archive-door.yml after door-contract, every action SHA-pinned, no Cloudflare credential.",
  "deviations": [
    "The gate step that names a green archive-door run could not be observed: no GitHub workflow run exists for this branch and the orchestrator cannot push or open a pull request from the worktree. The YAML passes actionlint and mirrors the proven install sequence."
  ],
  "concerns": [
    "The journey artifact records a literal '<dev.port>' placeholder in its route field while the list rows show 127.0.0.1:8791 (reviewer advisory F-DOOR-017-1).",
    "TC-3's 'in the same minute' is asserted as <60 s elapsed, which is the intended reading but not the literal wording (reviewer advisory F-DOOR-017-2)."
  ],
  "findings": [],
  "scope_impact": [
    {
      "target": "DOOR-017",
      "found": "The CLI proofs each covered one command; nothing proved the whole client-arc on one door in one run.",
      "change": "Added the J-CLIENT-ACCESS journey proof and a cli CI job to the archive-door workflow."
    }
  ],
  "feedback": []
}
```
