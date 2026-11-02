# TOOL-007 — Deploy the full catalog to the preview door and pass reference flow 2 live, retired-tool leg included

> Sprint: [`sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door`](./SPRINT.md) · Sequence: 2 · Wave: D
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P0
> Status: Backlog
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## BACKGROUND

**Problem.** Every gate step calls the preview door, and until this task it serves Sprint 01's seven tools. Nothing proves the `scheduled` export finishes a job on a deployed Worker.

**Why it matters.** PRD reference flow 2 is the door's proof, and DOOR-018 left its retired-tool leg for this sprint. A request-started embedding run can be evicted, and then only the cron finishes the job.

**Current.** DOOR-018 deployed the seven-tool door. EMB-001 prepared the preview index, bindings and migration, and EMB-002 wrote the worker and the `scheduled` handler.

**Desired.** The preview door serves all 50 names and passes reference flow 2 live, and a pending job with no request behind it reads `complete` inside 300 seconds.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Record the Current Version ID from `wrangler versions list --env preview` in the evidence JSON before deploying, so a rollback target exists.
- MUST: Deploy with `wrangler deploy --env preview`, and read the door address from `DOOR_URL` in `env.preview`.
- MUST: Issue a run-scoped client with `holo clients issue --env preview` and run reference flow 2: initialize, `tools/list`, `store_document`, `hybrid_search` hit, the filtered no-match, `add_subscription`, bad key.
- MUST: In the cron proof, save through the door, wait for `complete`, set only that one job row back to `pending` with the attempt fields cleared, send no /mcp request, and poll for at most 300 seconds.
- NEVER: Deploy production: it keeps Sprint 01's door until the production proof in Sprint 08.
- NEVER: Send an /mcp request during the cron wait: `waitUntil` could then finish the job instead of the cron.
- NEVER: Write a document or passage row by SQL, or print a key or a Cloudflare credential.
- NEVER: Put a literal `workers.dev` address in the test.
- STRICTLY: The only write to preview D1 by SQL is the one `embedding_jobs` row of the document this test saved.
- STRICTLY: Read the job row with `wrangler d1 execute holocron-archive-preview --remote --env preview --json`.
- STRICTLY: Each proof runs on the deployed door, so it binds no local port. Give each test a timeout of 10 minutes.

## SPECIFICATION

**Objective:** Deploy the full catalog to the preview door, pass reference flow 2 live with its retired-tool leg, and prove the deployed cron finishes a pending embedding job.

**Success state:** `TOOL-007-REFERENCE-FLOW` passes on the address in `env.preview` `DOOR_URL`: `tools/list` names `50` tools, `hybrid_search` finds the marker, the filtered query answers `0` with `facets`, `add_subscription` answers `TOOL_RETIRED`, a bad key answers `401` `KEY_UNKNOWN`, and the evidence JSON holds `1` Current Version ID. `TOOL-007-CRON-COMPLETES` passes: the reset row reads `complete` inside 300 seconds with `0` /mcp requests after the reset.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **deployed_preview** (cli): The preview stack from DOOR-021 under the operator's own Cloudflare login, with Sprint 01's door deployed and the embedding record's preview index and migrations applied. The door address is read from `DOOR_URL` in `env.preview`, never from a literal.
  - preview `tools/list` names 7 tools before this deploy
  - preview D1 holds no document with the run marker

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Reference flow 2 passes on the deployed preview door [PRIMARY]

**GIVEN** the preview stack under the operator's own Cloudflare login, with Sprint 01's door deployed and EMB-001's index and migration applied  
**WHEN** the test records the Current Version ID, deploys, issues a run-scoped client and runs initialize, `tools/list`, `store_document`, two `hybrid_search` calls, `add_subscription` and a bad key  
**THEN** `tools/list` names `50` tools; `hybrid_search` for the marker answers a row holding it; the filtered query answers `totalResults` `0` with `facets`; `add_subscription` answers `TOOL_RETIRED`; the bad key answers HTTP `401` `KEY_UNKNOWN`; the evidence JSON holds `1` Current Version ID

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-02/door-reference-flow.e2e.test.ts` |
| Test function | `TOOL-007-REFERENCE-FLOW` |
| Tier | `e2e` |
| Verification service | real deployed preview Worker with real D1, Workers AI and Vectorize, driven over Streamable HTTP by the official MCP SDK client; client written by the real `holo clients` CLI |
| Surface policy | `.spec/e2e-policy/archive-door-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW` |
| Positive example | after `wrangler deploy --env preview`, a client issued with `holo clients issue --env preview` runs the whole flow on the address in `env.preview` `DOOR_URL` |
| RED input | on the door Sprint 01 deployed, `tools/list` names 7 tools and `hybrid_search` answers `Tool hybrid_search not found` |

SCENARIO_SUMMARY: An agent with a run-scoped key walks reference flow 2 on the freshly deployed preview door and reads each named answer.

### AC-2 — The deployed cron finishes a pending job with no request behind it

**GIVEN** the same deployed door, with one document saved by this test and its job row reading `complete`  
**WHEN** the test sets that one row back to `pending` and sends no /mcp request  
**THEN** the row reads `complete` again inside 300 seconds, later than the reset, with `0` /mcp requests sent after it

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-02/door-reference-flow.e2e.test.ts` |
| Test function | `TOOL-007-CRON-COMPLETES` |
| Tier | `e2e` |
| Verification service | real deployed preview Worker with real D1, Workers AI and Vectorize, driven over Streamable HTTP by the official MCP SDK client; client written by the real `holo clients` CLI |
| Surface policy | `.spec/e2e-policy/archive-door-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-CRON-COMPLETES` |
| Positive example | a saved document's job, set back to pending with no /mcp request following it, reads `complete` again inside 300 seconds |
| RED input | on the door Sprint 01 deployed, the saved document's job never leaves `pending`, so the first wait fails after 300 seconds |

SCENARIO_SUMMARY: One job row set back to pending on the deployed door reads complete again with no request behind it, so only the cron can have finished it.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | `tools/list` names `50` tools when the test lists them on the deployed door. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW` |
| TC-2 | `hybrid_search` answers a row whose `content` holds the marker when the test searches for it. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW` |
| TC-3 | The filtered query answers `totalResults` `0` with `facets` when no document carries the category. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW` |
| TC-4 | `add_subscription` answers code `TOOL_RETIRED` when the test calls it. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW` |
| TC-5 | A bad key answers HTTP `401` with `KEY_UNKNOWN` when it posts to the deployed door. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW` |
| TC-6 | The evidence JSON holds `1` Current Version ID when the deploy has finished. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW` |
| TC-7 | The reset job row reads `complete` inside 300 seconds when no /mcp request follows the reset. | AC-2 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-CRON-COMPLETES` |

## READING LIST (canonical pattern first)

- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md :56-59 — reference flow 2 and its retired-tool leg
- .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-DOOR-018.md :23-36 — the deploy, version record and credential rules this repeats for preview only
- .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-DOOR-021.md :15-30 — the preview stack
- .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-DOOR-014.md :232-240 — the `scheduled` export and the every-minute cron that DOOR-014 adds; EMB-002 calls the worker from that same export

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/tests/sprint-02/door-reference-flow.e2e.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/archive/src/** - this task deploys what the earlier tasks landed; a wrong answer is fixed in the task that owns the handler
- packages/archive/wrangler.jsonc and packages/archive/migrations/** - EMB-001's
- packages/archive/tests/harness/** - shared helpers are used as they are
- packages/platform/** and packages/web/** - untouched

## CAPABILITY CHAIN

- **touches**: CAP-EMBD-01
- **prd**: UC-RETR-02, CAP-EMBD-01
- **provide**: the deployed preview door with every tool of this sprint, the address every gate step calls
- **provide**: the proof that the deployed `scheduled` export finishes a pending embedding job with no request starting it
- **consume**: `holo clients issue --env preview` (DOOR-007); the Workers deploy path (DOOR-022); the preview stack (DOOR-021)
- **consume**: the index, bindings, cron and migration 0003 (EMB-001); the `scheduled` handler and the `waitUntil` start in `src/index.ts` (EMB-002, on DOOR-014's export)
- **consume**: `connectClient()`, `rawPost()` (DOOR-016); `holo()` (CLI-102)
- **boundary_contract**: preview only: production keeps Sprint 01's door until the production proof in Sprint 08
- **boundary_contract**: never print a key or a Cloudflare credential
- **boundary_contract**: the cron proof changes one `embedding_jobs` row of the document it saved, on preview only, and writes no document or passage by SQL

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md (reference flow 2)
- AGENTS.md (Deploy Policy, Workers branch)

**Interaction notes**

- SCHEDULED: DOOR-014 adds the `scheduled` export and the every-minute cron, and EMB-002 calls `runEmbeddingJobs` from that export. If the row stays pending, the fix belongs to EMB-002's `src/index.ts`, never to this test.
- COLUMN NAMES: migration 0001 names the job columns in camelCase, so read `completedAt`, `attempts` and `lastError` by those names where this task's scenario says `completed_at`.
- LOCAL COUNTERPART: on wrangler 4.127.1, `GET /cdn-cgi/local/scheduled` fires the handler on plain `wrangler dev`. It is no substitute here, because this proof is about the deployed Worker.

**Pattern:**

```ts
const before = jobRow(documentId);
await waitFor(() => jobRow(documentId).status === 'complete', 300_000);
resetJob(documentId); // one UPDATE through `wrangler d1 execute --remote --env preview`
const resetAt = Date.now();
await waitFor(() => jobRow(documentId).status === 'complete', 300_000);
```

**Pattern source:** .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-DOOR-018.md:23-36

**Anti-pattern:** Skipping the deploy; a literal door address; an /mcp request during the cron wait; inserting a document or passage by SQL; a production deploy.

## AGENT INSTRUCTIONS (TDD Flow)

Write `door-reference-flow.e2e.test.ts` first and run both verify commands against the door Sprint 01 deployed, with the deploy step commented out for that run only: the flow fails because `tools/list` names 7 tools, and the cron proof fails because the job never leaves `pending`. Save the RED output under `.tmp/TOOL-007/cycle-1/red/`, restore the deploy step, and turn both GREEN, saving under `.tmp/TOOL-007/cycle-1/green/`.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| GREEN AC-1 | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW` | exit 0 | after `wrangler deploy --env preview`, a client issued with `holo clients issue --env preview` runs the whole flow on the address in `env.preview` `DOOR_URL` |
| GREEN AC-2 | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-CRON-COMPLETES` | exit 0 | a saved document's job, set back to pending with no /mcp request following it, reads `complete` again inside 300 seconds |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/tests/sprint-02/door-reference-flow.e2e.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/archive` imports nothing from `packages/platform` or `packages/web` |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: Reference flow 2 is the door's own proof, and it closes the retired-tool leg DOOR-018 left for this sprint. The deploy follows DOOR-018's rules for preview only.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/TOOL-007/cycle-N/`
- the evidence JSON holds the Current Version ID, the job row's before and after reads, and no key or credential
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- Both proofs ran on the deployed preview door; the address came from `DOOR_URL`
- No /mcp request was sent during the cron wait, and production was not deployed
- A failure was fixed in the owning task, not worked around in this test
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** TOOL-001 (the dead-name answers this deploy must ship), TOOL-002 (the update_document handler this deploy must ship), TOOL-003 (the hybrid_search handler this deploy must ship), TOOL-004 (the search_vector handler this deploy must ship), TOOL-005 (the research request handlers this deploy must ship), TOOL-006 (the research control handler this deploy must ship), EMB-001 (the index, bindings and migration this deploy must ship against), EMB-002 (the worker and scheduled handler this deploy must ship)
- **Blocks:** none

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/mcp-rules/README.md
- ~/Projects/brain/docs/mcp-rules/tools.md
- ~/Projects/brain/docs/mcp-rules/testing.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

SEED CHOICE: the cron proof saves through the real door and resets one job row. It writes no document or passage by SQL, because that would manufacture more state and the door surface policy bans it.

FOLD: if a preview deploy record is ever added beside this one, exactly one record deploys.

Sprint 01 tests this task changes (this task's write boundary gains them when Sprint 01 has landed and the task file is refreshed):

- None beyond the lists on the tasks whose code this deploy ships. DOOR-018's own test still asserts 7 tools; TOOL-001 lists that change.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "TOOL-007",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "deployed_preview": {
   "description": "The preview stack from DOOR-021 under the operator's own Cloudflare login, with Sprint 01's door deployed and the embedding record's preview index and migrations applied. The door address is read from `DOOR_URL` in `env.preview`, never from a literal.",
   "seed_method": "cli",
   "records": [
    "preview `tools/list` names 7 tools before this deploy",
    "preview D1 holds no document with the run marker"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the preview stack under the operator's own Cloudflare login, with Sprint 01's door deployed and EMB-001's index and migration applied WHEN the test records the Current Version ID, deploys, issues a run-scoped client and runs initialize, `tools/list`, `store_document`, two `hybrid_search` calls, `add_subscription` and a bad key THEN `tools/list` names `50` tools; `hybrid_search` for the marker answers a row holding it; the filtered query answers `totalResults` `0` with `facets`; `add_subscription` answers `TOOL_RETIRED`; the bad key answers HTTP `401` `KEY_UNKNOWN`; the evidence JSON holds `1` Current Version ID",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-02/door-reference-flow.e2e.test.ts",
   "test_function": "TOOL-007-REFERENCE-FLOW",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW",
   "positive_example": "after `wrangler deploy --env preview`, a client issued with `holo clients issue --env preview` runs the whole flow on the address in `env.preview` `DOOR_URL`",
   "red_input": "on the door Sprint 01 deployed, `tools/list` names 7 tools and `hybrid_search` answers `Tool hybrid_search not found`",
   "test_tier": "e2e",
   "verification_service": "real deployed preview Worker with real D1, Workers AI and Vectorize, driven over Streamable HTTP by the official MCP SDK client; client written by the real `holo clients` CLI",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/archive-door-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real deployed preview Worker with real D1, Workers AI and Vectorize, driven over Streamable HTTP by the official MCP SDK client; client written by the real `holo clients` CLI",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the deploy is skipped, so the live door still lists 7 tools",
      "the test talks to a local door or a mock, so `DOOR_URL` is not the address it called",
      "the retired leg is left out, so a live `add_subscription` is never observed"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "stdout",
      "file_artifact"
     ],
     "examples": [
      "the evidence JSON with the Current Version ID",
      "each answer from the flow"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the deployed preview door runs reference flow 2 and that a rollback target was recorded first",
     "examples": [
      "a test that deploys, then drives the address in `DOOR_URL` with the official client"
     ]
    },
    "cases": [
     {
      "start_ref": "deployed_preview",
      "action": {
       "actor": "api_client",
       "steps": [
        "record the Current Version ID, then deploy with `wrangler deploy --env preview`",
        "issue a run-scoped client with `holo clients issue --env preview`",
        "initialize, call `tools/list`, `store_document` with a run marker, `hybrid_search` for the marker, and `hybrid_search` with a category no document carries",
        "call `add_subscription`, then POST with the bearer `holo_not-a-real-key`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`tools/list` names `50` tools",
        "`hybrid_search` for the marker answers a row whose `content` holds the marker",
        "the filtered query answers `totalResults` `0` with `facets`",
        "`add_subscription` answers code `TOOL_RETIRED`",
        "the bad key answers HTTP `401` with `KEY_UNKNOWN`",
        "the evidence JSON holds `1` Current Version ID recorded before the deploy"
       ],
       "must_not_observe": [
        "`Tool hybrid_search not found`",
        "an empty `tools` array"
       ]
      }
     }
    ],
    "primary": true
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the same deployed door, with one document saved by this test and its job row reading `complete` WHEN the test sets that one row back to `pending` and sends no /mcp request THEN the row reads `complete` again inside 300 seconds, later than the reset, with `0` /mcp requests sent after it",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-02/door-reference-flow.e2e.test.ts",
   "test_function": "TOOL-007-CRON-COMPLETES",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-CRON-COMPLETES",
   "positive_example": "a saved document's job, set back to pending with no /mcp request following it, reads `complete` again inside 300 seconds",
   "red_input": "on the door Sprint 01 deployed, the saved document's job never leaves `pending`, so the first wait fails after 300 seconds",
   "test_tier": "e2e",
   "verification_service": "real deployed preview Worker with real D1, Workers AI and Vectorize, driven over Streamable HTTP by the official MCP SDK client; client written by the real `holo clients` CLI",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/archive-door-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real deployed preview Worker with real D1, Workers AI and Vectorize, driven over Streamable HTTP by the official MCP SDK client; client written by the real `holo clients` CLI",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the deployed `scheduled` export does not call `runEmbeddingJobs`, so the row stays `pending`, because no /mcp request follows to start the worker",
      "the cron is absent from `env.preview`, so nothing fires",
      "the test sends an /mcp request during the wait, so `waitUntil` could finish the job instead of the cron"
     ]
    },
    "evidence": {
     "forms": [
      "db_query",
      "stdout",
      "file_artifact"
     ],
     "examples": [
      "the row before and after the wait, with its timestamps"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the cron on the deployed Worker finishes a pending job with no request starting it, because that is the path readers depend on when a request-started run is evicted",
     "examples": [
      "a `scheduled` handler that calls the worker, on the every-minute cron"
     ]
    },
    "cases": [
     {
      "start_ref": "deployed_preview",
      "action": {
       "actor": "api_client",
       "steps": [
        "save a document with a run marker through `store_document` on the deployed door",
        "poll that document's `embedding_jobs` row with `wrangler d1 execute holocron-archive-preview --remote --env preview --json` until it is `complete`, for at most 300 seconds",
        "set that one row back to `pending`, with the attempt fields cleared, through the same command",
        "send no /mcp request, and poll the row for at most 300 seconds"
       ]
      },
      "end_state": {
       "must_observe": [
        "the row reads `complete` again inside 300 seconds",
        "its `completed_at` is later than the reset, with `0` /mcp requests sent after it"
       ],
       "must_not_observe": [
        "status `pending` after 300 seconds",
        "an empty row"
       ]
      }
     }
    ],
    "primary": false
   },
   "maps_to_ac": null
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "`tools/list` names `50` tools when the test lists them on the deployed door.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW",
   "positive_example": "`tools/list` after the deploy"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "`hybrid_search` answers a row whose `content` holds the marker when the test searches for it.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW",
   "positive_example": "the run marker"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The filtered query answers `totalResults` `0` with `facets` when no document carries the category.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW",
   "positive_example": "category `category-no-document-carries`"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "`add_subscription` answers code `TOOL_RETIRED` when the test calls it.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW",
   "positive_example": "`add_subscription` on the deployed door"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "A bad key answers HTTP `401` with `KEY_UNKNOWN` when it posts to the deployed door.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW",
   "positive_example": "the bearer `holo_not-a-real-key`"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "The evidence JSON holds `1` Current Version ID when the deploy has finished.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW",
   "positive_example": "the value recorded before the deploy"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "The reset job row reads `complete` inside 300 seconds when no /mcp request follows the reset.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-CRON-COMPLETES",
   "positive_example": "one `embedding_jobs` row set back to `pending`"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/tests/sprint-02/door-reference-flow.e2e.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/archive/src/** - this task deploys what the earlier tasks landed; a wrong answer is fixed in the task that owns the handler",
   "packages/archive/wrangler.jsonc and packages/archive/migrations/** - EMB-001's",
   "packages/archive/tests/harness/** - shared helpers are used as they are",
   "packages/platform/** and packages/web/** - untouched"
  ]
 }
}
-->
