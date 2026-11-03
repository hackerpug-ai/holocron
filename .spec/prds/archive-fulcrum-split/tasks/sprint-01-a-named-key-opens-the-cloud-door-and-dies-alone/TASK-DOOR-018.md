# DOOR-018 — Deploy the door to preview and production and verify it live

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Wave: N
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> Proposed By: cloudflare-workers-planner
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P1
> Status: ✅ Completed

Commit: caeb421b022879c9409103c85613a55c1adb4c0c

> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

## BACKGROUND

**Problem.** A Worker change is not done until it is deployed and verified live. **Why it matters.** Gate steps 34 and 35 open the production door, and every other gate step runs on the preview address this task deploys. **Current.** Both environments hold resources but no door build. **Desired.** Both doors deployed, with a rollback target recorded for each.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: deploy preview first, then production, with `wrangler deploy` following the Workers branch DOOR-022 adds to the Deploy Policy; the API token needs Workers, D1 and R2 scope
- MUST: record the Current Version ID of each environment (`wrangler versions list`) in the evidence JSON before the run, so a rollback target exists
- MUST: read the preview address from `DOOR_URL` in packages/archive/wrangler.jsonc `env.preview`, never from a literal in the test
- MUST: read the shared key from ~/.claude.json inside the test process only; never print it, log it or write it to evidence
- MUST: name the test with the token `DOOR-018-REFERENCE-FLOW`, give it a 10 minute timeout, and satisfy .spec/e2e-policy/archive-infra-surface.json
- NEVER: touch the device door at `mcp.holocrnlib.com`
- NEVER: write a document to production: production content tables stay empty until the migration
- NEVER: run `wrangler rollback` in the test
- NEVER: print or commit a key or a Cloudflare credential
- STRICTLY: the two write_allowed paths only; packages/archive/wrangler.jsonc is edited only if the live deploy exposes a missing var, and adds no route
- STRICTLY: the retired-tool leg of reference flow 2 joins when the catalog is completed

## SPECIFICATION

**Objective:** Deploy the door to preview and production and prove it live: reference flow 2, narrowed to this sprint's tools, on the deployed preview address, plus the production refusals.

**Success state:** On preview the flow initializes, lists the 7 tools, saves, finds the saved marker, finds nothing for an absent token, answers 404 off /mcp and KEY_UNKNOWN to a bad key; production answers KEY_UNKNOWN to a random key and ARCHIVE_READ_ONLY to a write with the imported shared key; the evidence JSON holds 2 Current Version IDs.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **deployed_door** (cli): preview and production doors deployed by wrangler; preview D1 holds no document containing the run marker; production content tables are empty
  - preview address printed by wrangler deploy and held in env.preview vars DOOR_URL
  - production DOOR_URL set

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The reference flow passes on the deployed preview door and production refuses writes and unknown keys

**GIVEN** deployed_door and DOOR-020 has imported the shared key into production
**WHEN** the test runs the reference flow with the official MCP SDK client over Streamable HTTP against the preview address read from env.preview DOOR_URL, then asks the production door for an unknown key and a write with the imported shared key
**THEN** preview answers initialize, lists the 7 tools, saves, finds the marker and finds nothing for an absent token, unknown paths answer 404, unknown keys answer KEY_UNKNOWN, production refuses the write with ARCHIVE_READ_ONLY, and each environment's Current Version ID is recorded

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door018-reference-flow.e2e.test.ts` |
| Test function | `DOOR-018-REFERENCE-FLOW` |
| Tier | `e2e` |
| Verification service | `deployed Workers door on Cloudflare (preview and production) driven by the official MCP SDK client over Streamable HTTP` |
| Surface policy | `.spec/e2e-policy/archive-infra-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door018-reference-flow.e2e.test.ts -t DOOR-018-REFERENCE-FLOW` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: deployed Workers door on Cloudflare (preview and production) driven by the official MCP SDK client over Streamable HTTP
- **negative control** — would fail if:
  - the preview door is not deployed so DOOR_URL does not answer
  - production is deployed without DOOR_MODE and accepts the write
  - a route other than /mcp answers 200
  - search_fts is a hardcoded response
- **evidence**: api_response, file_artifact (capture required: True)
- **case 1** — start `deployed_door` · actor: api_client
  - step: read DOOR_URL for preview from packages/archive/wrangler.jsonc env.preview
  - step: MCP initialize and tools/list with an issued write-scoped key
  - step: store_document with marker zq<RUN>, search_fts for zq<RUN>, search_fts for an absent token
  - step: tools/list with key 'holo_not-a-real-key'; GET /anything-else without a key
  - step: wrangler versions list for each environment, write Current Version ID to the evidence JSON
  - step: production: tools/list with a random key, then store_document with the imported shared key read from ~/.claude.json in memory
  - must_observe: preview initialize returns `serverInfo.name` and a `protocolVersion` of `2025-06-18` or later
  - must_observe: preview tools/list names exactly 7 tools: `get_document`, `list_documents`, `research_deliver`, `search_fts`, `share_document`, `store_document`, `unshare_document`
  - must_observe: search_fts for zq<RUN> returns totalResults 1
  - must_observe: search_fts for the absent token returns totalResults 0
  - must_observe: unknown key answers 401 with KEY_UNKNOWN
  - must_observe: GET /anything-else answers 404
  - must_observe: production random key answers 401 with `KEY_UNKNOWN`
  - must_observe: production store_document with the imported key answers isError with code ARCHIVE_READ_ONLY and production documents count stays 0
  - must_observe: evidence JSON holds 2 `currentVersionId` values, one per environment, each a 36-character UUID
  - must_not_observe: empty tools/list
  - must_not_observe: a literal Worker URL in the test source
  - must_not_observe: the shared key value in any log or evidence file
  - must_not_observe: a Cloudflare error page or bare 500

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | Preview tools/list names exactly the 7 tools of this sprint. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door018-reference-flow.e2e.test.ts -t DOOR-018-REFERENCE-FLOW` |
| TC-2 | search_fts for the run marker returns totalResults 1 and for an absent token 0. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door018-reference-flow.e2e.test.ts -t DOOR-018-REFERENCE-FLOW` |
| TC-3 | An unknown key answers 401 KEY_UNKNOWN and an unknown path answers 404 on preview. | AC-1 | error_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door018-reference-flow.e2e.test.ts -t DOOR-018-REFERENCE-FLOW` |
| TC-4 | Production answers KEY_UNKNOWN to a random key. | AC-1 | error_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door018-reference-flow.e2e.test.ts -t DOOR-018-REFERENCE-FLOW` |
| TC-5 | Production answers ARCHIVE_READ_ONLY to a write with the imported key and stores nothing. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door018-reference-flow.e2e.test.ts -t DOOR-018-REFERENCE-FLOW` |
| TC-6 | The evidence JSON holds a Current Version ID for preview and for production. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door018-reference-flow.e2e.test.ts -t DOOR-018-REFERENCE-FLOW` |

## READING LIST (canonical pattern first)

- `.spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md` :15-25 - archive Worker lane, pre-promotion lane
- `AGENTS.md` :286-326 - device-host deploy policy this deploy mirrors (plus the Workers branch DOOR-022 adds)
- `packages/docs-reader/wrangler.jsonc` :1-12 - a deployed workers.dev Worker in this account
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md` :50-80 - KEY_UNKNOWN, ARCHIVE_READ_ONLY codes
- `.spec/e2e-policy/archive-infra-surface.json` :whole file - the governed surface policy this e2e proof satisfies

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/wrangler.jsonc (MODIFY)
- packages/archive/tests/sprint-01/door018-reference-flow.e2e.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/web/**
- packages/platform/**
- packages/docs-reader/**

## CAPABILITY CHAIN

- **touches**: CAP-DEPL-01, CAP-KEY-01
- **provide**: deployed preview door with every tool of this sprint
- **provide**: deployed production door that admits only issued or imported clients and refuses writes
- **provide**: door reference flow run against the deployed preview address
- **consume**: this sprint's door tools (DOOR-010 to DOOR-015, DOOR-019)
- **consume**: `holo clients` (DOOR-007, DOOR-008)
- **consume**: door and CLI test lanes (DOOR-016, DOOR-017)
- **consume**: the Workers branch of the Deploy Policy (DOOR-022)
- **consume**: the production write lock (CFW-007)
- **boundary_contract**: a platform change is not done until it is deployed and verified live
- **boundary_contract**: production content tables stay empty until the migration; gate documents are written only to preview
- **boundary_contract**: the reference flow reads the door address from DOOR_URL, never a literal
- **boundary_contract**: the deploy records the Current Version ID of each environment so DOOR-level rollback has a target

## DESIGN / CODE PATTERN

- ORDER: RED test (preview not yet reachable), deploy preview, deploy production, GREEN.
- The preview issued key for the flow comes from `holo clients issue` on preview (DOOR-007), run by the test through the real CLI.

**Pattern:** Record the rollback target, deploy, then run the reference flow against the real deployed address with the official MCP SDK client.

**Pattern source:** packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs (real wrangler subprocess lane); @modelcontextprotocol/sdk StreamableHTTPClientTransport

**Anti-pattern:** a literal Worker URL in the test; a canned tools/list; writing to production.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing test FIRST and capture RED under `.tmp/DOOR-018/cycle-1/red/`, then deploy both environments, then GREEN. The test runs through packages/archive/vitest.config.ts (DOOR-016).

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| AC-1 | `pnpm -C packages/archive exec vitest run tests/sprint-01/door018-reference-flow.e2e.test.ts -t DOOR-018-REFERENCE-FLOW` | 1 test passes, 0 fail |
| versions recorded | `pnpm -C packages/archive exec wrangler versions list --env preview` | a Current Version ID equal to the one in the evidence JSON |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/tests/sprint-01/door018-reference-flow.e2e.test.ts` | exit 0 |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: CAP-DEPL-01 names cloudflare-workers-implementer as an owner; AGENTS.md requires a deployed, live-verified platform change.

## EVIDENCE GATES

- RED and GREEN logs under .tmp/DOOR-018/cycle-N/
- evidence JSON with both Current Version IDs kept under .tmp/DOOR-018/
- no stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- the preview address comes from DOOR_URL
- no key value appears in any log or evidence file
- production holds no document written by the test
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: DOOR-008, DOOR-015, DOOR-017, DOOR-020, DOOR-022, CFW-007
- Blocks: none

## CODING STANDARDS

- AGENTS.md Deploy Policy
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- human_test_hook: preview-door-reachable-at-printed-address. Gate steps 2, 34, 35 and 36 exercise this task.
- FUSION F6: depends on DOOR-020 because the production leg uses the imported shared key.
- FUSION F3: verify selects this file and the token; the e2e proof names archive-infra-surface.json.
- The default-deny live check (any path except /mcp answers 404) lives here so DOOR-002 needs no test file.
- Credential note: the production leg reads the shared key from ~/.claude.json in memory; deploying needs the operator's Cloudflare login.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DOOR-018",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "deployed_door": {
   "description": "preview and production doors deployed by wrangler; preview D1 holds no document containing the run marker; production content tables are empty",
   "seed_method": "cli",
   "records": [
    "preview address printed by wrangler deploy and held in env.preview vars DOOR_URL",
    "production DOOR_URL set"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN deployed_door and DOOR-020 has imported the shared key into production WHEN the test runs the reference flow with the official MCP SDK client over Streamable HTTP against the preview address read from env.preview DOOR_URL, then asks the production door for an unknown key and a write with the imported shared key THEN preview answers initialize, lists the 7 tools, saves, finds the marker and finds nothing for an absent token, unknown paths answer 404, unknown keys answer KEY_UNKNOWN, production refuses the write with ARCHIVE_READ_ONLY, and each environment's Current Version ID is recorded",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door018-reference-flow.e2e.test.ts",
   "test_function": "DOOR-018-REFERENCE-FLOW",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door018-reference-flow.e2e.test.ts -t DOOR-018-REFERENCE-FLOW",
   "test_tier": "e2e",
   "verification_service": "deployed Workers door on Cloudflare (preview and production) driven by the official MCP SDK client over Streamable HTTP",
   "surface_policy": ".spec/e2e-policy/archive-infra-surface.json",
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "deployed Workers door on Cloudflare (preview and production) driven by the official MCP SDK client over Streamable HTTP",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the preview door is not deployed so DOOR_URL does not answer",
      "production is deployed without DOOR_MODE and accepts the write",
      "a route other than /mcp answers 200",
      "search_fts is a hardcoded response"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "file_artifact"
     ],
     "examples": [
      "versions JSON",
      "tools/list response"
     ],
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "deployed_door",
      "action": {
       "actor": "api_client",
       "steps": [
        "read DOOR_URL for preview from packages/archive/wrangler.jsonc env.preview",
        "MCP initialize and tools/list with an issued write-scoped key",
        "store_document with marker zq<RUN>, search_fts for zq<RUN>, search_fts for an absent token",
        "tools/list with key 'holo_not-a-real-key'; GET /anything-else without a key",
        "wrangler versions list for each environment, write Current Version ID to the evidence JSON",
        "production: tools/list with a random key, then store_document with the imported shared key read from ~/.claude.json in memory"
       ]
      },
      "end_state": {
       "must_observe": [
        "preview initialize returns `serverInfo.name` and a `protocolVersion` of `2025-06-18` or later",
        "preview tools/list names exactly 7 tools: `get_document`, `list_documents`, `research_deliver`, `search_fts`, `share_document`, `store_document`, `unshare_document`",
        "search_fts for zq<RUN> returns totalResults 1",
        "search_fts for the absent token returns totalResults 0",
        "unknown key answers 401 with KEY_UNKNOWN",
        "GET /anything-else answers 404",
        "production random key answers 401 with `KEY_UNKNOWN`",
        "production store_document with the imported key answers isError with code ARCHIVE_READ_ONLY and production documents count stays 0",
        "evidence JSON holds 2 `currentVersionId` values, one per environment, each a 36-character UUID"
       ],
       "must_not_observe": [
        "empty tools/list",
        "a literal Worker URL in the test source",
        "the shared key value in any log or evidence file",
        "a Cloudflare error page or bare 500"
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
   "description": "Preview tools/list names exactly the 7 tools of this sprint.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door018-reference-flow.e2e.test.ts -t DOOR-018-REFERENCE-FLOW"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "search_fts for the run marker returns totalResults 1 and for an absent token 0.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door018-reference-flow.e2e.test.ts -t DOOR-018-REFERENCE-FLOW"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "An unknown key answers 401 KEY_UNKNOWN and an unknown path answers 404 on preview.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door018-reference-flow.e2e.test.ts -t DOOR-018-REFERENCE-FLOW"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "Production answers KEY_UNKNOWN to a random key.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door018-reference-flow.e2e.test.ts -t DOOR-018-REFERENCE-FLOW"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "Production answers ARCHIVE_READ_ONLY to a write with the imported key and stores nothing.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door018-reference-flow.e2e.test.ts -t DOOR-018-REFERENCE-FLOW"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "The evidence JSON holds a Current Version ID for preview and for production.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door018-reference-flow.e2e.test.ts -t DOOR-018-REFERENCE-FLOW"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/wrangler.jsonc",
   "packages/archive/tests/sprint-01/door018-reference-flow.e2e.test.ts"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "DOOR-018",
  "commit_sha": "caeb421b022879c9409103c85613a55c1adb4c0c",
  "done": "Deployed the archive door to preview then production and proved both live with DOOR-018-REFERENCE-FLOW. Preview: initialize serverInfo.name holocron-archive, protocolVersion 2025-06-18, 7 tools, store_document marker saved, search_fts marker 1 / absent 0, bad key 401 KEY_UNKNOWN, GET /anything-else 404. Production: random key 401 KEY_UNKNOWN, imported shared key write refused ARCHIVE_READ_ONLY, documents 0 -> 0. Both currentVersionId values recorded (preview 707839d5-6b28-4643-875d-19da60238e43, production 4741d89d-331c-471e-8695-73c4f587998f).",
  "deviations": [
    "Used pnpm exec wrangler rather than npx wrangler; both resolve to the pinned 4.127.1.",
    "Created a gitignored node_modules symlink to the primary checkout so the lane could resolve vitest and wrangler; no tracked file changed.",
    "Production had no deployed Worker before this deploy, so its rollback target is honestly null.",
    "Two GREEN attempts: the first failed only on version parsing, fixed in-file with no product change.",
    "No edit to packages/archive/wrangler.jsonc was needed."
  ],
  "concerns": [
    "The production leg needs HOLO_KEY_MCP in the process environment; the test fails closed without it.",
    "Preview D1 accumulates one client row and one document per run; preview documents is no longer empty.",
    "This deploy registered the every-minute delivery-cleanup cron on production for the first time.",
    "Root typecheck does not cover packages/archive test files; pre-existing posture."
  ],
  "findings": [
    "The production Worker holocron-archive did not exist before this task; DOOR-018 is production's first door build.",
    "The deployed preview was still the DOOR-002 scaffold at the start; the RED log is that real answer.",
    "~/.claude.json stores the shared key as an unexpanded ${HOLO_KEY_MCP} reference; the test resolves it explicitly."
  ],
  "scope_impact": [],
  "feedback": [
    "The task's step ordering produced a RED whose failure named the exact cause and made both deploys observable.",
    "wrangler versions list never prints a Current Version ID; recording from deployments status and cross-checking is the honest way.",
    "Consider a rehearsal path for the production leg; the ARCHIVE_READ_ONLY proof depends on DOOR_MODE being read-only."
  ]
}
```
