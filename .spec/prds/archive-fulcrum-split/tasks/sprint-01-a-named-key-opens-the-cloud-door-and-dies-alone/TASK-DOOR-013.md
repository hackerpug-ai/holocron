# DOOR-013 — Measure the deployed size limits the door must state

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Wave: D
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> Proposed By: cloudflare-workers-planner
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P1
> Status: ✅ Completed

Commit: 1138f9450df761e7aa79bc6f4712b87029ff64e0

> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

## BACKGROUND

**Problem.** Official documentation disagrees on the D1 row cap, so the door cannot state a size limit it has not measured. **Why it matters.** `store_document` and `research_deliver` must name a byte limit at the door instead of truncating a write, and the migration importer's row guard reads the same number. **Current.** No measurement exists. **Desired.** A measured, dated limits.ts.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: deploy a throwaway probe Worker `holocron-archive-limits-probe` bound ONLY to the preview database, POST bodies of growing size, insert each body into a scratch table through a bound parameter (a 100 KB statement cap makes `wrangler d1 execute` unable to write a large row), and report the first refusal and the largest accepted request body
- MUST: record the numbers in src/door/limits.ts with the date and wrangler version; the save and delivery tools and the later import row guard read their caps from this file
- MUST: delete the probe Worker and drop the scratch table after the run
- MUST: name the test with the token `DOOR-013-LIMITS`, give it a 10 minute timeout, and satisfy .spec/e2e-policy/archive-infra-surface.json
- NEVER: bind the probe to the production database
- NEVER: add a probe route to the archive Worker: packages/archive/src/index.ts stays untouched and default-deny stays intact
- NEVER: leave the probe Worker or the scratch table behind
- NEVER: print or commit a Cloudflare credential
- STRICTLY: only the five write_allowed paths are written
- STRICTLY: limits.ts exports numbers and names; it holds no logic

## SPECIFICATION

**Objective:** Measure, on the deployed preview stack, the largest D1 row written through a bound parameter and the largest request body a deployed Worker accepts, and state them in limits.ts.

**Success state:** The probe result JSON holds `maxAcceptedRowBytes`, `firstRefusedRowBytes` and `maxAcceptedRequestBodyBytes`; limits.ts carries limits no larger than those, with date and wrangler version; the probe Worker and the scratch table are gone.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **preview_d1_migrated** (migration_fixture): preview D1 holocron-archive-preview with migration 0001 applied; no probe Worker deployed; no scratch table
  - no Worker named holocron-archive-limits-probe
  - no table probe_scratch

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The probe measures the deployed row and body limits, leaves nothing behind, and limits.ts matches the measurement

**GIVEN** preview_d1_migrated and DOOR-003 applied to the preview database
**WHEN** the test runs packages/archive/scripts/probe-limits.ts, which deploys the throwaway probe Worker, posts bodies of growing size, inserts each through a bound parameter, records the first refusal and the largest accepted request body, deletes the Worker and drops the scratch table
**THEN** the probe result JSON holds the measured integers, limits.ts states byte limits no larger than the measurement with the date and wrangler version, the probe Worker no longer exists and no scratch table remains

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door013-limits.e2e.test.ts` |
| Test function | `DOOR-013-LIMITS` |
| Tier | `e2e` |
| Verification service | `deployed Cloudflare probe Worker bound to preview D1 holocron-archive-preview` |
| Surface policy | `.spec/e2e-policy/archive-infra-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door013-limits.e2e.test.ts -t DOOR-013-LIMITS` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: deployed Cloudflare probe Worker bound to preview D1 holocron-archive-preview
- **negative control** — would fail if:
  - the probe inserts through a literal SQL statement so the 100 KB cap hides the real row limit
  - limits.ts holds a hardcoded value not taken from the probe result
  - the probe Worker or scratch table is left behind
  - the probe binds to the production database
- **evidence**: file_artifact, stdout, db_query (capture required: True)
- **case 1** — start `preview_d1_migrated` · actor: cli_user
  - step: run packages/archive/scripts/probe-limits.ts: deploy holocron-archive-limits-probe, POST bodies of growing size, insert each through a bound parameter, record first refusal and largest accepted request body, delete the Worker, drop the scratch table
  - step: read packages/archive/src/door/limits.ts and the probe result JSON
  - must_observe: probe result JSON maxAcceptedRowBytes is an integer above 102400, which proves a bound parameter was used past the 100 KB statement cap
  - must_observe: `firstRefusedRowBytes` is greater than `maxAcceptedRowBytes` by at most one probe step
  - must_observe: `maxAcceptedRequestBodyBytes` is an integer above 1048576
  - must_observe: limits.ts `MAX_ROW_BYTES` is no larger than `maxAcceptedRowBytes` and a comment holds the date and wrangler version 4.127.1 or the version in use
  - must_observe: `wrangler deployments list --name holocron-archive-limits-probe` exits with code 1 because the Worker is gone
  - must_observe: sqlite_master on the preview D1 has no table named probe_scratch
  - must_not_observe: MAX_ROW_BYTES of 0 or a guessed round number with no probe result
  - must_not_observe: a probe route in packages/archive/src/index.ts
  - must_not_observe: a Worker named holocron-archive-limits-probe still deployed

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | maxAcceptedRowBytes is an integer above 102400, which proves a bound parameter. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door013-limits.e2e.test.ts -t DOOR-013-LIMITS` |
| TC-2 | firstRefusedRowBytes exceeds maxAcceptedRowBytes by at most one probe step. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door013-limits.e2e.test.ts -t DOOR-013-LIMITS` |
| TC-3 | limits.ts MAX_ROW_BYTES is no larger than the measured row bytes and records date and wrangler version. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door013-limits.e2e.test.ts -t DOOR-013-LIMITS` |
| TC-4 | The probe Worker is deleted and the scratch table is gone after the run. | AC-1 | error_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door013-limits.e2e.test.ts -t DOOR-013-LIMITS` |
| TC-5 | packages/archive/src/index.ts has no probe route. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door013-limits.e2e.test.ts -t DOOR-013-LIMITS` |

## READING LIST (canonical pattern first)

- `.spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md` :55-64 - documented D1 limits that disagree
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/08-technical-risks.md` :1-57 - risks 13 and 19
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md` :1-138 - Still open before implementation or cutover
- `packages/archive/wrangler.jsonc` :whole file - env.preview names the preview database the probe binds to
- `.spec/e2e-policy/archive-infra-surface.json` :whole file - the governed surface policy this e2e proof satisfies

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/scripts/probe-limits.ts (NEW)
- packages/archive/scripts/probe-worker/wrangler.jsonc (NEW)
- packages/archive/scripts/probe-worker/index.ts (NEW)
- packages/archive/src/door/limits.ts (NEW)
- packages/archive/tests/sprint-01/door013-limits.e2e.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/**
- packages/web/**
- packages/archive/src/index.ts

## CAPABILITY CHAIN

- **touches**: CAP-DELIV-01, CAP-MIGR-01
- **provide**: measured D1 row-size boundary (through a bound parameter, from inside a deployed Worker) and Worker request-body ceiling on the deployed preview stack
- **provide**: limits.ts: the byte limits the door enforces and names, which the migration importer's row guard also reads
- **consume**: deployed preview database (DOOR-021, DOOR-003)
- **boundary_contract**: a size limit is stated at the door, never discovered as a truncated write
- **boundary_contract**: the probe Worker is bound only to the preview database, writes only to a scratch table that it drops, and is deleted after the run
- **boundary_contract**: the archive Worker gains no probe route: default-deny stays intact

## DESIGN / CODE PATTERN

- ORDER: RED test (limits.ts absent), probe Worker and script, run against preview, write limits.ts from the result, GREEN, delete the Worker.

**Pattern:** A throwaway Worker deployed beside the product, bound to the preview database only, driven by a script, then deleted.

**Pattern source:** packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs (real wrangler subprocess lane)

**Anti-pattern:** measuring through `wrangler d1 execute` (capped at 100 KB per statement); leaving the probe deployed; adding a probe route to the product Worker.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing test FIRST and capture RED under `.tmp/DOOR-013/cycle-1/red/`, then the probe and limits.ts. The test runs through packages/archive/vitest.config.ts (DOOR-016). The preview database already holds migration 0001 (DOOR-003).

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| AC-1 | `pnpm -C packages/archive exec vitest run tests/sprint-01/door013-limits.e2e.test.ts -t DOOR-013-LIMITS` | 1 test passes, 0 fail |
| probe gone | `pnpm -C packages/archive exec wrangler deployments list --name holocron-archive-limits-probe` | exit code 1 |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/scripts packages/archive/src/door/limits.ts packages/archive/tests/sprint-01/door013-limits.e2e.test.ts` | exit 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: Owns Worker and D1 limits; this closes the row-size half of an open PRD prerequisite.

## EVIDENCE GATES

- RED and GREEN logs under .tmp/DOOR-013/cycle-N/
- probe-result.json kept under .tmp/DOOR-013/
- no stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- the numbers in limits.ts come from the probe result, not from documentation
- the probe wrote through a bound parameter
- the probe Worker and scratch table are gone
- src/index.ts is untouched
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: DOOR-003
- Blocks: DOOR-010, DOOR-014

## CODING STANDARDS

- AGENTS.md Deploy Policy
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- human_test_hook: oversize-save-refused-naming-limit. Gate step 25 exercises this task through `PAYLOAD_TOO_LARGE`.
- FUSION F3: verify selects this file and the token; e2e proof names archive-infra-surface.json.
- Credential note: deploying and deleting the probe needs the operator's Cloudflare login with Workers and D1 scope.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DOOR-013",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "preview_d1_migrated": {
   "description": "preview D1 holocron-archive-preview with migration 0001 applied; no probe Worker deployed; no scratch table",
   "seed_method": "migration_fixture",
   "records": [
    "no Worker named holocron-archive-limits-probe",
    "no table probe_scratch"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN preview_d1_migrated and DOOR-003 applied to the preview database WHEN the test runs packages/archive/scripts/probe-limits.ts, which deploys the throwaway probe Worker, posts bodies of growing size, inserts each through a bound parameter, records the first refusal and the largest accepted request body, deletes the Worker and drops the scratch table THEN the probe result JSON holds the measured integers, limits.ts states byte limits no larger than the measurement with the date and wrangler version, the probe Worker no longer exists and no scratch table remains",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door013-limits.e2e.test.ts",
   "test_function": "DOOR-013-LIMITS",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door013-limits.e2e.test.ts -t DOOR-013-LIMITS",
   "test_tier": "e2e",
   "verification_service": "deployed Cloudflare probe Worker bound to preview D1 holocron-archive-preview",
   "surface_policy": ".spec/e2e-policy/archive-infra-surface.json",
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "deployed Cloudflare probe Worker bound to preview D1 holocron-archive-preview",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the probe inserts through a literal SQL statement so the 100 KB cap hides the real row limit",
      "limits.ts holds a hardcoded value not taken from the probe result",
      "the probe Worker or scratch table is left behind",
      "the probe binds to the production database"
     ]
    },
    "evidence": {
     "forms": [
      "file_artifact",
      "stdout",
      "db_query"
     ],
     "examples": [
      "probe-result.json"
     ],
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "preview_d1_migrated",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run packages/archive/scripts/probe-limits.ts: deploy holocron-archive-limits-probe, POST bodies of growing size, insert each through a bound parameter, record first refusal and largest accepted request body, delete the Worker, drop the scratch table",
        "read packages/archive/src/door/limits.ts and the probe result JSON"
       ]
      },
      "end_state": {
       "must_observe": [
        "probe result JSON maxAcceptedRowBytes is an integer above 102400, which proves a bound parameter was used past the 100 KB statement cap",
        "`firstRefusedRowBytes` is greater than `maxAcceptedRowBytes` by at most one probe step",
        "`maxAcceptedRequestBodyBytes` is an integer above 1048576",
        "limits.ts `MAX_ROW_BYTES` is no larger than `maxAcceptedRowBytes` and a comment holds the date and wrangler version 4.127.1 or the version in use",
        "`wrangler deployments list --name holocron-archive-limits-probe` exits with code 1 because the Worker is gone",
        "sqlite_master on the preview D1 has no table named probe_scratch"
       ],
       "must_not_observe": [
        "MAX_ROW_BYTES of 0 or a guessed round number with no probe result",
        "a probe route in packages/archive/src/index.ts",
        "a Worker named holocron-archive-limits-probe still deployed"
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
   "description": "maxAcceptedRowBytes is an integer above 102400, which proves a bound parameter.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door013-limits.e2e.test.ts -t DOOR-013-LIMITS"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "firstRefusedRowBytes exceeds maxAcceptedRowBytes by at most one probe step.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door013-limits.e2e.test.ts -t DOOR-013-LIMITS"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "limits.ts MAX_ROW_BYTES is no larger than the measured row bytes and records date and wrangler version.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door013-limits.e2e.test.ts -t DOOR-013-LIMITS"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The probe Worker is deleted and the scratch table is gone after the run.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door013-limits.e2e.test.ts -t DOOR-013-LIMITS"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "packages/archive/src/index.ts has no probe route.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door013-limits.e2e.test.ts -t DOOR-013-LIMITS"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/scripts/probe-limits.ts",
   "packages/archive/scripts/probe-worker/wrangler.jsonc",
   "packages/archive/scripts/probe-worker/index.ts",
   "packages/archive/src/door/limits.ts",
   "packages/archive/tests/sprint-01/door013-limits.e2e.test.ts"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "DOOR-013",
  "commit_sha": "1138f9450df761e7aa79bc6f4712b87029ff64e0",
  "done": "DOOR-013 measured the deployed sizes the door must state instead of trusting docs. The proof deploys the throwaway Worker holocron-archive-limits-probe bound only to the preview D1 database (holocron-archive-preview) behind a run-scoped token, creates probe_scratch, grows a POSTed body until D1 refuses, inserts each size through ONE fixed statement with a bound parameter (INSERT INTO probe_scratch (payload) VALUES (?)) and reads each row back with length(CAST(payload AS BLOB)) so a short store cannot pass as an acceptance, then narrows the boundary to a 4 KiB step. Measured on the deployed stack with wrangler 4.127.1 on 2026-11-02: maxAcceptedRowBytes 8388608 (8 MiB) stored and read back byte-for-byte, firstRefusedRowBytes 8392704 with D1_ERROR: string or blob too big: SQLITE_TOOBIG (exactly one 4096-byte step past the acceptance), and maxAcceptedRequestBodyBytes 33554432 (the probe's 32 MiB ceiling, accepted with no refusal). src/door/limits.ts now states MAX_ROW_BYTES 8323072 (the measured maximum minus 64 KiB of headroom for the row's other columns) and MAX_REQUEST_BODY_BYTES 33554432 with the date and wrangler version, and exports the raw measurement so DOOR-010/DOOR-014 and the import row guard read their caps from here. The probe deletes its Worker and drops its scratch table; the e2e test proves both are gone, that the probe config never carries the production database id, that the probe inserts through a placeholder plus .bind(), and that src/index.ts gained no probe route.",
  "deviations": [
    "No product-Worker redeploy was performed: packages/archive/src/index.ts is untouched and no module it imports changed, so the deployed bundle is unchanged. The only live deploy this task adds is the probe Worker, which is deployed and deleted inside the run by contract.",
    "MAX_REQUEST_BODY_BYTES equals the largest body the probe confirmed (32 MiB); no platform refusal was reached inside the bounded ceiling, so the door declares the cap rather than relying on the platform to refuse. Documented as such in limits.ts."
  ],
  "concerns": [
    "DOOR-002-PIN runs a real `pnpm install --frozen-lockfile` at the worktree root. In this worktree node_modules is a symlink to the primary checkout, so pnpm prompts to remove and reinstall the modules directories; when the whole package suite runs in one process, that reinstall deletes node_modules/.bin mid-run and every later case fails with `spawn .../node_modules/.bin/wrangler ENOENT`. Evidence: green/package-suite-regression.log shows the prompt text and the ENOENT for DOOR-003/DOOR-013/HARNESS-BOOT; the same tests pass individually (green/DOOR-013-LIMITS.green-alone.log, green/door003-alone-after-churn.log). This is a pre-existing worktree/pnpm interaction in DOOR-002's test, not a regression from this change. It also wrote into the primary checkout's node_modules (mtimes changed); node_modules/wrangler and .bin/wrangler were checked afterwards and still resolve."
  ],
  "findings": [
    "The real D1 row/value cap on the deployed preview stack is exactly 8 MiB (8,388,608 bytes accepted and read back; 8,392,704 refused with SQLITE_TOOBIG). The documented 2 MB figure in 03-data-schema.md and risk 13 is wrong by 4x on this stack.",
    "D1 also enforces a separate 32 MiB RPC argument limit that answers a different error ('Serialized RPC arguments or return values are limited to 32MiB'). The probe stays under 24 MiB so that boundary can never be reported as the row cap; a note in probe-limits.ts records why.",
    "Documents that store content near the measured cap would otherwise risk D1 refusing after the door had answered, which is exactly the truncated-write failure the PRD's boundary contract forbids; MAX_ROW_BYTES therefore sits 64 KiB below the measurement."
  ],
  "scope_impact": [
    {
      "target": "DOOR-013",
      "found": "No measurement existed and official docs disagree on the D1 row cap (03-data-schema.md says 2 MB); the door therefore could not state a size limit, and store_document/research_deliver had no cap to name.",
      "change": "Added a throwaway probe Worker config + handler, a driver script that deploys/probes/verifies cleanup and writes .tmp/DOOR-013/probe-result.json, the measured src/door/limits.ts (MAX_ROW_BYTES 8323072, MAX_REQUEST_BODY_BYTES 33554432, raw measurement 8388608 / 8392704 / 33554432, dated 2026-11-02, wrangler 4.127.1), and tests/sprint-01/door013-limits.e2e.test.ts which runs the live probe and proves the numbers, the bound-parameter insert, and the absence of the probe Worker and scratch table afterwards."
    }
  ],
  "feedback": []
}
```
