# DOOR-001 — Capture the pre-split door contract from the running device gateway

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Sequence: 1 · Wave: B
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 3 · TYPE: INFRA · PRIORITY: P1
> Status: ✅ Completed

Commit: e75061c35e12049219416cbe9c2c81d558bb2395
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## BACKGROUND

**Problem.** The cloud door must keep the tool names and result shapes that agents use today, and nothing records them from the running device gateway.

**Why it matters.** DOOR-010, DOOR-011, DOOR-019 and DOOR-012 each compare the cloud door with this capture. Without it they would compare against a guess, and a renamed key would surface only at the switch (risk 7).

**Current.** At HEAD 4f6ff66ec `listTools()` in `packages/platform/src/tools/registry.ts` returns 49 tools, the same count as the frozen manifest. No file under `packages/archive` exists. BFF-001 adds the hold script in wave A.

**Desired.** A committed capture of all 49 tools and 9 result samples, taken from the held device stack with a real MCP client, and a check command that can never pass without a live gateway.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Capture with the official SDK client from BFF-001's held stack. Read `mcpUrl` and `key` from the hold script's first stdout line (trpc-planner's ruling).
- MUST: Commit all 49 tools and cross-check their names against the frozen manifest. On any difference, print the names on each side only and exit non-zero.
- MUST: Pin `deep_research`, `quick_research`, `deep_research_result`, `deep_research_control` and `search_vector` by schema only.
- NEVER: Never import from `packages/web`, and never widen BFF-001's seed: create any document a sample needs through `store_document` on the held door.
- NEVER: Never write the run-scoped key into a committed file or a log.
- NEVER: Never hand-edit a captured file, and never mock the gateway.
- STRICTLY: Samples are compared by key set and value type, because ids and timestamps differ on every run. Schemas are compared for equality.
- STRICTLY: The `hybrid_search` sample needs the local fleet up. When the fleet is down the capture and the check fail closed; they are never skipped.

## SPECIFICATION

**Objective:** Record what the device door answers today, before any cloud door code exists: every tool's name and schemas, and one raw result for each surviving stored-data tool, in files that later door tasks compare against.

**Success state:** With the hold script running, `bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs` passes 3 tests: the check exits `0` and prints `49 tools match the manifest`; `samples/` holds exactly 9 files in the pinned shapes; and the check exits non-zero against an address where no gateway listens.

**Implementation steps:**

1. Start BFF-001's hold script, `node packages/web/e2e/contracts/hold-device-stack.mjs`. It boots the seeded device stack on a private Postgres and prints the `/mcp` URL and a run-scoped key. Reach it over HTTP only; import nothing from `packages/web`.
2. Write `packages/archive/scripts/capture-pre-split-door.ts`, run with bun. It takes `--url`, `--key` and `--out`, connects the official SDK `Client` over `StreamableHTTPClientTransport`, and calls `tools/list`.
3. Write `packages/archive/tests/harness/pre-split/tools.json`: every tool's `name`, `description`, `inputSchema` and `outputSchema`, sorted by name. Today `listTools()` in `packages/platform/src/tools/registry.ts` returns 49 tools.
4. Cross-check the 49 names against the `tools:` ids in `.spec/prds/mk6-migration/10-technical-requirements/14-mcp-compatibility-manifest.yaml`. On any difference, print the names on each side only and exit non-zero.
5. Write one raw `CallToolResult` per file under `packages/archive/tests/harness/pre-split/samples/`: `hybrid_search.json`, `search_fts.json`, `get_document.hit.json`, `get_document.miss.json`, `list_documents.json`, `store_document.json`, `update_document.json`, `share_document.json`, `unshare_document.json`. Create any document a sample needs through `store_document` on the held door; never widen BFF-001's seed.
6. Pin `deep_research`, `quick_research`, `deep_research_result`, `deep_research_control` and `search_vector` by schema only: they appear in `tools.json` and get no sample file.
7. Add `--check`: capture again in memory and compare with the committed files. Schemas must be equal. Samples are compared by key set and value type, because ids and timestamps differ on every run. Exit 0 only when all match.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **held_device_stack** (cli): BFF-001's hold script, `node packages/web/e2e/contracts/hold-device-stack.mjs`, running: the real device stack on a run-scoped private Postgres with the default seeded world. Its first stdout line is one JSON object with `mcpUrl`, `key` and `seed`. The local fleet is up. The capture this task committed sits under `packages/archive/tests/harness/pre-split/`.
  - `mcpUrl` ends in `/mcp`
  - the gateway lists 49 tools
  - default world: 19 documents

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The committed capture equals what the running gateway lists: 49 tools, cross-checked against the frozen manifest

**GIVEN** BFF-001's hold script running, and the capture this task committed under `tests/harness/pre-split/`  
**WHEN** the test runs `bun packages/archive/scripts/capture-pre-split-door.ts --url <mcpUrl> --key <key> --check`  
**THEN** the run exits `0` and prints `49 tools match the manifest`; `tools.json` holds `49` entries whose names equal the live `tools/list` names and the manifest's `tools:` ids

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/pre-split-capture.test.mjs` |
| Test function | `DOOR-001-CAPTURE-CHECK` |
| Tier | `integration` |
| Verification service | the real device gateway held by BFF-001's hold script on a private Postgres, with the local fleet up, read by the official MCP SDK client inside the capture script; run by bun test |
| Surface policy | `None` |
| Verify | `bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs -t DOOR-001-CAPTURE-CHECK` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the real device gateway held by BFF-001's hold script on a private Postgres, with the local fleet up, read by the official MCP SDK client inside the capture script; run by bun test
- **negative control** — would fail if:
  - `--check` is a stub that prints the success line without connecting
  - the capture files are hand-written (static) and differ from the live `tools/list`
  - the manifest cross-check is removed, so a renamed tool passes
- **evidence**: stdout, file_artifact (capture required: True)
- **build proof**: anything that proves the committed tool names and schemas are what the running device gateway answers, and that they match the frozen manifest
- **case 1** — start `held_device_stack` · actor: cli_user
  - step: read `mcpUrl` and `key` from the hold script's first stdout line
  - step: run the capture script with `--check` and read its exit code and output
  - step: read `tools.json`
  - must_observe: the `--check` run exits `0` and prints `49 tools match the manifest`
  - must_observe: `tools.json` holds `49` entries, each with `name`, `description`, `inputSchema` and `outputSchema`
  - must_observe: the `store_document` entry's `inputSchema.required` lists `title` and `content`
  - must_not_observe: an empty `tools.json`
  - must_not_observe: a tool name present on only one side

</details>

### AC-2 — One result sample is pinned for each surviving stored-data tool, and none for the schema-only tools

**GIVEN** the same held stack and committed capture  
**WHEN** the test reads the files under `tests/harness/pre-split/samples/`  
**THEN** exactly `9` sample files exist; the `get_document` miss is the bare `null` text with no `structuredContent`; the hit carries at least `13` keys; the five schema-only tools have no sample

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/pre-split-capture.test.mjs` |
| Test function | `DOOR-001-SAMPLES` |
| Tier | `integration` |
| Verification service | the real device gateway held by BFF-001's hold script on a private Postgres, with the local fleet up, read by the official MCP SDK client inside the capture script; run by bun test |
| Surface policy | `None` |
| Verify | `bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs -t DOOR-001-SAMPLES` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the real device gateway held by BFF-001's hold script on a private Postgres, with the local fleet up, read by the official MCP SDK client inside the capture script; run by bun test
- **negative control** — would fail if:
  - the samples are hand-written fixtures (static), not results the gateway returned
  - the miss sample is recorded as an empty object instead of the bare `null` text
  - a sample was captured from a mock gateway
- **evidence**: file_artifact (capture required: True)
- **build proof**: anything that proves each sample is a raw result the device gateway returned for that tool, in the shape later door tasks compare against
- **case 1** — start `held_device_stack` · actor: cli_user
  - step: list `tests/harness/pre-split/samples/`
  - step: read `get_document.miss.json`, `get_document.hit.json` and `share_document.json`
  - must_observe: `samples/` holds exactly `9` files: `hybrid_search.json`, `search_fts.json`, `get_document.hit.json`, `get_document.miss.json`, `list_documents.json`, `store_document.json`, `update_document.json`, `share_document.json`, `unshare_document.json`
  - must_observe: `get_document.miss.json` has `content[0].text` `null` and no `structuredContent` key
  - must_observe: `get_document.hit.json` has a `structuredContent` with at least `13` keys, among them `documentId`, `shareToken` and `shareUrl`
  - must_observe: `share_document.json` has a `structuredContent.shareUrl` that ends `/d/` plus its `shareToken`
  - must_not_observe: a sample for `deep_research`, `quick_research`, `deep_research_result`, `deep_research_control` or `search_vector`
  - must_not_observe: an empty sample file

</details>

### AC-3 — The check fails closed when no gateway answers, and the script takes nothing from packages/web

**GIVEN** the committed capture, and no gateway listening at `http://127.0.0.1:9/mcp`  
**WHEN** the test runs the capture script with `--check --url http://127.0.0.1:9/mcp --key x`  
**THEN** the run exits with a code of `1` or higher and names the URL; the committed files are unchanged; the script source holds `0` occurrences of `packages/web`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/pre-split-capture.test.mjs` |
| Test function | `DOOR-001-FAILS-CLOSED` |
| Tier | `integration` |
| Verification service | the real device gateway held by BFF-001's hold script on a private Postgres, with the local fleet up, read by the official MCP SDK client inside the capture script; run by bun test |
| Surface policy | `None` |
| Verify | `bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs -t DOOR-001-FAILS-CLOSED` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the real device gateway held by BFF-001's hold script on a private Postgres, with the local fleet up, read by the official MCP SDK client inside the capture script; run by bun test
- **negative control** — would fail if:
  - `--check` compares the committed files with themselves and never connects (a static pass)
  - a connection failure is caught and treated as success (stub)
  - the check rewrites the committed files instead of comparing
- **evidence**: stdout, file_artifact (capture required: True)
- **build proof**: anything that proves the committed files alone can never pass the check, so a green check always means a live gateway was read
- **case 1** — start `held_device_stack` · actor: cli_user
  - step: run the capture script with `--check --url http://127.0.0.1:9/mcp --key x`
  - step: run `git status --porcelain packages/archive/tests/harness/pre-split`
  - step: count occurrences of `packages/web` in the script source
  - must_observe: the run exits with a code of `1` or higher and its output names `http://127.0.0.1:9/mcp`
  - must_observe: `git status --porcelain` prints `0` lines for the capture directory
  - must_observe: the script source holds `0` occurrences of `packages/web`
  - must_not_observe: exit `0` with no gateway: the committed files alone passing
  - must_not_observe: the line `49 tools match the manifest`
  - must_not_observe: an empty error output

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The capture script exits 0 and prints `49 tools match the manifest` when `--check` runs against the held device stack. | AC-1 | happy_path | `bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs -t DOOR-001-CAPTURE-CHECK` |
| TC-2 | `tools.json` holds 49 entries when the capture has been committed. | AC-1 | happy_path | `bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs -t DOOR-001-CAPTURE-CHECK` |
| TC-3 | `samples/` holds exactly 9 files when the capture has been committed. | AC-2 | happy_path | `bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs -t DOOR-001-SAMPLES` |
| TC-4 | `get_document.miss.json` has no `structuredContent` key when the gateway answered a miss. | AC-2 | edge_case | `bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs -t DOOR-001-SAMPLES` |
| TC-5 | The capture script exits non-zero when `--check` runs against an address where no gateway listens. | AC-3 | error | `bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs -t DOOR-001-FAILS-CLOSED` |

## READING LIST (canonical pattern first)

- packages/platform/src/tools/registry.ts :125-230 — the one registry of 49 tools whose names and schemas the gateway lists
- .spec/prds/mk6-migration/10-technical-requirements/14-mcp-compatibility-manifest.yaml :1-60 — the frozen manifest: 49 tool ids under `tools:` to cross-check against
- packages/platform/src/mcp/gateway.ts :12-73 — how a result is placed: an object in structuredContent, anything else as text only, which is why the miss sample is the bare `null` text
- packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs :95-130 — canonical pattern for holding a real device stack as a child process and stopping its process group
- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md :14-25 — the tool contracts the cloud door keeps: identical names, input schemas and output schemas

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/tests/harness/pre-split/ (NEW)
- packages/archive/scripts/capture-pre-split-door.ts (NEW)
- packages/archive/tests/sprint-01/pre-split-capture.test.mjs (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/** - the device gateway is read, never changed
- packages/web/** - BFF-001's hold script and fixtures are used as they are
- packages/archive/tests/harness/door-harness.ts, harness-boot.test.ts - DOOR-016's
- packages/archive/src/** - no door code exists yet

## CAPABILITY CHAIN

- **touches**: CAP-DEPL-01
- **provide**: `packages/archive/tests/harness/pre-split/tools.json`: 49 tool names with their input and output schemas
- **provide**: `packages/archive/tests/harness/pre-split/samples/`: one raw result for each surviving document, search and share tool
- **provide**: `capture-pre-split-door.ts --check`: re-reads the live gateway and compares it with the committed files
- **consume**: BFF-001's hold script: its first stdout line is one JSON object with `mcpUrl`, `key` and `seed`
- **consume**: the frozen manifest `.spec/prds/mk6-migration/10-technical-requirements/14-mcp-compatibility-manifest.yaml`
- **consume**: the local fleet, because the device embeds a `hybrid_search` query
- **boundary_contract**: tool names and result shapes stay equal between the device door and the cloud door
- **boundary_contract**: the capture reaches the held stack over HTTP only and imports nothing from `packages/web`
- **boundary_contract**: data beyond the default world is created through the door being captured; BFF-001's seed is never widened

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md (Tool contracts)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/08-technical-risks.md (risk 7)

**Interaction notes**

- RUNNER: the test file is `.test.mjs` and runs under `bun test`, so it needs no vitest config and the door lane's `tests/sprint-*/**/*.test.ts` include never collects it.
- HOLD SCRIPT: the test starts it as a child process, reads the first stdout line, and closes its stdin at the end; the script then exits 0 and stops its own process groups.
- HYBRID SEARCH: the device embeds the query through the local fleet, and the default world has no passages. Store one document through the door first, then capture the sample.

**Pattern:**

```ts
const hold = spawn('node', ['packages/web/e2e/contracts/hold-device-stack.mjs'], { stdio: ['pipe', 'pipe', 'inherit'] });
const { mcpUrl, key } = JSON.parse(await firstLine(hold.stdout));
const run = spawnSync('bun', ['packages/archive/scripts/capture-pre-split-door.ts', '--url', mcpUrl, '--key', key, '--check']);
expect(run.status).toBe(0);
expect(run.stdout.toString()).toContain('49 tools match the manifest');
hold.stdin.end();
```

**Pattern source:** `packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs:95-130`

**Anti-pattern:** Writing the capture by hand; comparing sample values instead of key sets and types; a check that passes with the gateway stopped; importing a mapper from `packages/web`; adding documents to BFF-001's seed.

## AGENT INSTRUCTIONS (TDD Flow)

Write `pre-split-capture.test.mjs` FIRST and run it: all three tests fail, because the script and the capture do not exist. Save that RED run under `.tmp/DOOR-001/cycle-1/red/`. Then write the script, run the capture once against the held stack, commit the files it wrote, and turn the tests GREEN in AC order. Start the local fleet before the capture; if it is down, stop and report it.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED then GREEN (capture lane) | `bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs` | exit 1 with 3 failed tests before the script exists; exit 0 with 3 passed after |
| record checklist 1 | `bun packages/archive/scripts/capture-pre-split-door.ts --url "$URL" --key "$KEY" --check` | with the hold script running: exit 0 and the line `49 tools match the manifest` |
| record checklist 2 and 3 | `jq length packages/archive/tests/harness/pre-split/tools.json; ls packages/archive/tests/harness/pre-split/samples \| wc -l` | prints `49` then `9` |
| record checklist 4 and 5 | `jq -r '.content[0].text' packages/archive/tests/harness/pre-split/samples/get_document.miss.json; jq '.structuredContent \| keys \| length' packages/archive/tests/harness/pre-split/samples/get_document.hit.json` | prints `null`, then a number of at least `13` |
| record checklist 6 and 7 | `grep -c "packages/web" packages/archive/scripts/capture-pre-split-door.ts` | prints `0`; and with the hold script stopped, the checklist 1 command exits non-zero |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/scripts/capture-pre-split-door.ts packages/archive/tests/sprint-01/pre-split-capture.test.mjs` | exit 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: Owns the MCP tool surface and its shape contract; mcp-reviewer reviews.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/DOOR-001/cycle-N/`
- the `--check` output from the GREEN run
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- The capture came from the held device stack: the reviewer re-runs `--check` with the hold script running and sees exit 0
- The check exits non-zero with the hold script stopped
- Every `verify` selects `pre-split-capture.test.mjs` and exactly one test
- No run-scoped key appears in any committed file

## DEPENDENCIES

- Depends on: BFF-001
- Blocks: DOOR-010

## CODING STANDARDS

- AGENTS.md
- ~/Projects/brain/docs/mcp-rules/testing.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

- DEVIATION FROM THE RECORD, ONE PATH: `write_allowed` gains `packages/archive/tests/sprint-01/pre-split-capture.test.mjs (NEW)`. The settled record holds no test file, and both publish gates need one: every requirement row must carry a `verify`, and the flow checker refuses a `verify` that does not select a test file in this task's `write_allowed` (BROAD_PROOF_COMMAND). Dependencies, wave and points are unchanged.
- RECORD CHECKLIST: items 1 and 2 are AC-1; items 3, 4 and 5 are AC-2; items 6 and 7 are AC-3. The seven commands also stand as verification gates.
- BLOCKER TO NAME: the capture and the check need BFF-001's hold script (a private Postgres) and the local fleet. Neither needs a Cloudflare credential.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DOOR-001",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "held_device_stack": {
   "description": "BFF-001's hold script, `node packages/web/e2e/contracts/hold-device-stack.mjs`, running: the real device stack on a run-scoped private Postgres with the default seeded world. Its first stdout line is one JSON object with `mcpUrl`, `key` and `seed`. The local fleet is up. The capture this task committed sits under `packages/archive/tests/harness/pre-split/`.",
   "seed_method": "cli",
   "records": [
    "`mcpUrl` ends in `/mcp`",
    "the gateway lists 49 tools",
    "default world: 19 documents"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN BFF-001's hold script running, and the capture this task committed under `tests/harness/pre-split/` WHEN the test runs `bun packages/archive/scripts/capture-pre-split-door.ts --url <mcpUrl> --key <key> --check` THEN the run exits `0` and prints `49 tools match the manifest`; `tools.json` holds `49` entries whose names equal the live `tools/list` names and the manifest's `tools:` ids",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/pre-split-capture.test.mjs",
   "test_function": "DOOR-001-CAPTURE-CHECK",
   "verify": "bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs -t DOOR-001-CAPTURE-CHECK",
   "test_tier": "integration",
   "verification_service": "the real device gateway held by BFF-001's hold script on a private Postgres, with the local fleet up, read by the official MCP SDK client inside the capture script; run by bun test",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real device gateway held by BFF-001's hold script on a private Postgres, with the local fleet up, read by the official MCP SDK client inside the capture script; run by bun test",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "`--check` is a stub that prints the success line without connecting",
      "the capture files are hand-written (static) and differ from the live `tools/list`",
      "the manifest cross-check is removed, so a renamed tool passes"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "file_artifact"
     ],
     "examples": [
      "the `--check` output line"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the committed tool names and schemas are what the running device gateway answers, and that they match the frozen manifest",
     "examples": [
      "a real MCP client calling `tools/list` on the held stack and a deep comparison with `tools.json`"
     ]
    },
    "cases": [
     {
      "start_ref": "held_device_stack",
      "action": {
       "actor": "cli_user",
       "steps": [
        "read `mcpUrl` and `key` from the hold script's first stdout line",
        "run the capture script with `--check` and read its exit code and output",
        "read `tools.json`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the `--check` run exits `0` and prints `49 tools match the manifest`",
        "`tools.json` holds `49` entries, each with `name`, `description`, `inputSchema` and `outputSchema`",
        "the `store_document` entry's `inputSchema.required` lists `title` and `content`"
       ],
       "must_not_observe": [
        "an empty `tools.json`",
        "a tool name present on only one side"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the same held stack and committed capture WHEN the test reads the files under `tests/harness/pre-split/samples/` THEN exactly `9` sample files exist; the `get_document` miss is the bare `null` text with no `structuredContent`; the hit carries at least `13` keys; the five schema-only tools have no sample",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/pre-split-capture.test.mjs",
   "test_function": "DOOR-001-SAMPLES",
   "verify": "bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs -t DOOR-001-SAMPLES",
   "test_tier": "integration",
   "verification_service": "the real device gateway held by BFF-001's hold script on a private Postgres, with the local fleet up, read by the official MCP SDK client inside the capture script; run by bun test",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real device gateway held by BFF-001's hold script on a private Postgres, with the local fleet up, read by the official MCP SDK client inside the capture script; run by bun test",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the samples are hand-written fixtures (static), not results the gateway returned",
      "the miss sample is recorded as an empty object instead of the bare `null` text",
      "a sample was captured from a mock gateway"
     ]
    },
    "evidence": {
     "forms": [
      "file_artifact"
     ],
     "examples": [
      "the listing of `samples/`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves each sample is a raw result the device gateway returned for that tool, in the shape later door tasks compare against",
     "examples": [
      "write each raw `CallToolResult` to its own file at capture time"
     ]
    },
    "cases": [
     {
      "start_ref": "held_device_stack",
      "action": {
       "actor": "cli_user",
       "steps": [
        "list `tests/harness/pre-split/samples/`",
        "read `get_document.miss.json`, `get_document.hit.json` and `share_document.json`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`samples/` holds exactly `9` files: `hybrid_search.json`, `search_fts.json`, `get_document.hit.json`, `get_document.miss.json`, `list_documents.json`, `store_document.json`, `update_document.json`, `share_document.json`, `unshare_document.json`",
        "`get_document.miss.json` has `content[0].text` `null` and no `structuredContent` key",
        "`get_document.hit.json` has a `structuredContent` with at least `13` keys, among them `documentId`, `shareToken` and `shareUrl`",
        "`share_document.json` has a `structuredContent.shareUrl` that ends `/d/` plus its `shareToken`"
       ],
       "must_not_observe": [
        "a sample for `deep_research`, `quick_research`, `deep_research_result`, `deep_research_control` or `search_vector`",
        "an empty sample file"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-3",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the committed capture, and no gateway listening at `http://127.0.0.1:9/mcp` WHEN the test runs the capture script with `--check --url http://127.0.0.1:9/mcp --key x` THEN the run exits with a code of `1` or higher and names the URL; the committed files are unchanged; the script source holds `0` occurrences of `packages/web`",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/pre-split-capture.test.mjs",
   "test_function": "DOOR-001-FAILS-CLOSED",
   "verify": "bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs -t DOOR-001-FAILS-CLOSED",
   "test_tier": "integration",
   "verification_service": "the real device gateway held by BFF-001's hold script on a private Postgres, with the local fleet up, read by the official MCP SDK client inside the capture script; run by bun test",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real device gateway held by BFF-001's hold script on a private Postgres, with the local fleet up, read by the official MCP SDK client inside the capture script; run by bun test",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "`--check` compares the committed files with themselves and never connects (a static pass)",
      "a connection failure is caught and treated as success (stub)",
      "the check rewrites the committed files instead of comparing"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "file_artifact"
     ],
     "examples": [
      "the non-zero exit code and its message"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the committed files alone can never pass the check, so a green check always means a live gateway was read",
     "examples": [
      "exit non-zero on any connection or comparison failure, before writing anything"
     ]
    },
    "cases": [
     {
      "start_ref": "held_device_stack",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run the capture script with `--check --url http://127.0.0.1:9/mcp --key x`",
        "run `git status --porcelain packages/archive/tests/harness/pre-split`",
        "count occurrences of `packages/web` in the script source"
       ]
      },
      "end_state": {
       "must_observe": [
        "the run exits with a code of `1` or higher and its output names `http://127.0.0.1:9/mcp`",
        "`git status --porcelain` prints `0` lines for the capture directory",
        "the script source holds `0` occurrences of `packages/web`"
       ],
       "must_not_observe": [
        "exit `0` with no gateway: the committed files alone passing",
        "the line `49 tools match the manifest`",
        "an empty error output"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "The capture script exits 0 and prints `49 tools match the manifest` when `--check` runs against the held device stack.",
   "maps_to_ac": "AC-1",
   "verify": "bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs -t DOOR-001-CAPTURE-CHECK"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "`tools.json` holds 49 entries when the capture has been committed.",
   "maps_to_ac": "AC-1",
   "verify": "bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs -t DOOR-001-CAPTURE-CHECK"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "`samples/` holds exactly 9 files when the capture has been committed.",
   "maps_to_ac": "AC-2",
   "verify": "bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs -t DOOR-001-SAMPLES"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "`get_document.miss.json` has no `structuredContent` key when the gateway answered a miss.",
   "maps_to_ac": "AC-2",
   "verify": "bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs -t DOOR-001-SAMPLES"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The capture script exits non-zero when `--check` runs against an address where no gateway listens.",
   "maps_to_ac": "AC-3",
   "verify": "bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs -t DOOR-001-FAILS-CLOSED"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/tests/harness/pre-split/",
   "packages/archive/scripts/capture-pre-split-door.ts",
   "packages/archive/tests/sprint-01/pre-split-capture.test.mjs"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "DOOR-001",
  "commit_sha": "e75061c35e12049219416cbe9c2c81d558bb2395",
  "done": "Captured the pre-split door contract from the running device gateway and committed the oracle three downstream door tasks compare against. `packages/archive/scripts/capture-pre-split-door.ts` connects the official MCP SDK `Client` over `StreamableHTTPClientTransport` to BFF-001's held device stack (read from its first-stdout-line JSON banner; nothing imported from `packages/web`, 0 occurrences), writes `tests/harness/pre-split/tools.json` (49 tools, `name`/`description`/`inputSchema`/`outputSchema`, sorted by name, cross-checked against the 49 `tools:` ids of the frozen manifest — differences print the names on each side and exit non-zero) and `samples/` (nine raw `CallToolResult`s: the miss is the bare `null` text with no `structuredContent`; the hit carries 15 `structuredContent` keys including `shareToken` and `shareUrl`). Extra data is created through the door itself with `store_document`, so BFF-001's seed is never widened; the five research/vector tools are pinned by schema only. `--check` re-captures in memory, compares schemas for equality and samples by key set and value type, writes nothing, and exits 0 only when a live gateway answered — proven by the negative control: untampered exit 0 with `49 tools match the manifest`, hand-edited `tools.json` exit 1, a dropped sample key exit 1, a miss recorded as `\"{}\"` exit 1, restored-from-git exit 0 again. `pre-split-capture.test.mjs` runs under `bun test` (deliberately `.mjs`, so the door lane's `.test.ts` include never collects it) and boots the hold script itself: RED 3 failed, GREEN 3 passed. Two commits: d84f7b60d (the capture, script and test) and 93180a717 (pinning the miss literal in the check).",
  "deviations": [
    "One documented extension to \"compare samples by key set and value type\": the `get_document.miss` sample's `content[0].text` is pinned literally to `\"null\"`. `\"null\"` and `\"{}\"` are both strings, so a shape comparison cannot distinguish the bare-null contract from the empty-object anti-pattern the task explicitly forbids — the check would have passed a hand-edited miss file and left DOOR-011/DOOR-019 comparing against a wrong oracle. `missContractProblem` states the rule once: no `structuredContent` key, non-empty `content`, `content[0].text === 'null'`. Every other sample field is still compared by type only.",
    "Added `packages/archive/tests/harness/pre-split/README.md` inside the WRITE-ALLOWED directory: what each file is, which fields are compared how, and the re-capture command. It records no key and no run-scoped value.",
    "Two commits rather than one: the capture landed first (d84f7b60d), then the miss-contract pin (93180a717) after the negative control showed the gap. The orchestrator lands both."
  ],
  "concerns": [
    "`pnpm -C packages/archive run test:door` fails on `DOOR-010-SAVE-READ-WRITER` with `fetch failed / ECONNRESET` when the whole lane runs, and the same test passes when run alone at the same SHA. This is pre-existing and environmental, not caused by DOOR-001, and is proven with the same command at base: at 8a1ff55b5 without my change the full lane fails identically (`green/gate-test-door-BASE-8a1ff55b5.log`, exit 1, same test, same ECONNRESET), while the isolated case passes at base (`green/gate-door-documents-BASE-8a1ff55b5.log`, exit 0) and at my SHA (`green/gate-door-documents-retry-2.log`, exit 0). The `door-harness.ts` docstring names the cause class: every door lane boots `wrangler dev` on the one fixed port from `wrangler.jsonc` (8791), and a concurrent sprint session was running a held device stack while my lane ran, so the port pidfile is shared across worktrees. 11 of 12 tests in the lane pass, including all five other files.",
    "The check's `--check` run creates one document per invocation on the held stack (through `store_document`) so the search samples are real hits. On BFF-001's run-scoped private Postgres that is disposable, and no sample asserts a count, but a caller pointing `--check` at a long-lived gateway would add one document per run.",
    "Nine of the 49 tools advertise no `outputSchema`, so `tools.json` records `null` for them. A downstream task that assumes every entry has a schema object must handle that; this is the gateway's real answer, not a capture gap."
  ],
  "findings": [
    "The device registry and the frozen manifest agree exactly: 49 ids, same set, same names — verified by both `register('...')` extraction from `packages/platform/src/tools/registry.ts` and the manifest's `tools:` block, and confirmed live by `tools/list` over the held stack.",
    "`get_document` on a device hit answers 15 `structuredContent` keys (documentId, title, content, status, isPublic, shareToken, shareUrl, date, createdAt, category, researchType, publishedAt, updatedAt, data_plane, source), comfortably above the 13 the AC requires; the miss answers `{\"content\":[{\"type\":\"text\",\"text\":\"null\"}]}` with no `structuredContent` and no `isError`.",
    "`shareUrl` is built from the row's current share state, so the `get_document` hit only carries `shareUrl` if the capture shares first — a capture that read the document before sharing would have recorded a null there and silently weakened the oracle for every later door task.",
    "The default seeded world has no passage matching a fresh query, so `search_fts` and `hybrid_search` samples are only non-empty if a document is stored through the door first; `hybrid_search` additionally needs the local fleet, which was up (12 models at `/v1/models`, `qwen3-embedding` answering 1024 dimensions). Both samples came back with 1 result each.",
    "BFF-001's hold script boots the full stack — private Postgres 18, `holo seed:e2e --reset` reporting 19 documents, the real Hono origin — in roughly five seconds on this machine, so all six test runs and both negative-control runs in this cycle were cheap enough to run against the real thing every time.",
    "`grep -c packages/web` on the script exits 1 while printing `0`, because `grep -c` returns non-zero when the count is zero; the count is what the checklist asks for, not the exit code, and the AC-3 test asserts the count directly."
  ],
  "scope_impact": [
    {
      "target": "DOOR-001",
      "found": "No file existed under `packages/archive` for this contract (`git ls-tree` showed none), while `listTools()` in `packages/platform/src/tools/registry.ts` returns 49 tools and the frozen manifest lists the same 49 ids. DOOR-010 had shipped with a substituted schema oracle because this capture did not exist (its header comment says so).",
      "change": "Added exactly the three WRITE-ALLOWED paths: `packages/archive/scripts/capture-pre-split-door.ts` (capture + `--check`), `packages/archive/tests/sprint-01/pre-split-capture.test.mjs` (three integration cases), and `packages/archive/tests/harness/pre-split/` (tools.json, 9 samples, README). 13 files, 3668 insertions, no other path touched."
    }
  ],
  "feedback": []
}
```
