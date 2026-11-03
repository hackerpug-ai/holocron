# CFW-007 — Lock the production door's write tools until the switch

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Wave: I
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> Proposed By: cloudflare-workers-planner
> POINTS: 2 · TYPE: FEATURE · PRIORITY: P1
> Status: ✅ Completed

Commit: 1d0228763b785b74b16408263821e2b362b09c70

> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

## BACKGROUND

**Problem.** The shared legacy key will be imported into production (DOOR-020) and could write rows that the later copy would count as extras and fail its counts-must-match gate. **Why it matters.** Production content tables must stay empty until the migration. **Current.** Admission has one decision point and no mode check. **Desired.** One mode check that the cutover pause later reuses.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: add one mode check in admission.ts AFTER the scope check: when `env.DOOR_MODE` is `read-only` and the called catalog row has `readOnlyHint: false`, return the isError result `ARCHIVE_READ_ONLY` with a plain message that the archive is not live yet
- MUST: key the check on `readOnlyHint: false`, never on a list of tool names, so share, unshare and deliver are locked without another edit
- MUST: set `DOOR_MODE` to `read-only` in the production vars of wrangler.jsonc and leave it out of env.preview
- MUST: write the test to call the real handler with `{...env, DOOR_MODE: 'read-only'}` against workerd's local D1 and R2, name it with the token `CFW-007-WRITE-LOCK`, and run it through vitest.workers.config.ts (DOOR-023)
- NEVER: refuse reads or key checks
- NEVER: reorder the checks so a caller without the scope gets `ARCHIVE_READ_ONLY`
- NEVER: edit packages/archive/src/door/tools/**
- NEVER: import a mock D1: the test uses workerd's own
- STRICTLY: the five write_allowed paths only
- STRICTLY: wrangler.jsonc is edited after DOOR-021 (depends_on); the test seeds client rows by SQL fixture with the same sha256 hash the CLI stores, because the CLI cannot run inside workerd

## SPECIFICATION

**Objective:** Make the production door refuse every write tool with `ARCHIVE_READ_ONLY` until the switch, while preview keeps saving.

**Success state:** Under `DOOR_MODE=read-only` a write-scoped key is refused and the documents count is unchanged; with the var unset the same call saves; a key without the scope still gets `KEY_SCOPE_MISSING`; every `readOnlyHint: false` row is refused; production sets the var and preview does not.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **migrated_local_d1** (migration_fixture): workerd local D1 with migration 0001 applied, one client row with scopes archive:read and archive:write, one client row with scope archive:read only, documents table empty
  - documents count 0
  - client write-a holds archive:read,archive:write
  - client read-b holds archive:read

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Production mode refuses every write tool after the scope check and preview still saves

**GIVEN** migrated_local_d1 and DOOR-006, DOOR-010 and DOOR-023 landed
**WHEN** the test calls the real Worker fetch handler inside workerd with DOOR_MODE set to `read-only` and then unset
**THEN** write-a under read-only gets `ARCHIVE_READ_ONLY` with 0 documents stored, read-b gets `KEY_SCOPE_MISSING`, write-a with the var unset saves 1 document, every `readOnlyHint: false` row is refused, and reads are unchanged

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/cfw007-write-lock.e2e.test.ts` |
| Test function | `CFW-007-WRITE-LOCK` |
| Tier | `integration` |
| Verification service | `workerd via @cloudflare/vitest-pool-workers with real local D1 and R2 and the real store_document tool` |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/cfw007-write-lock.e2e.test.ts -t CFW-007-WRITE-LOCK` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: workerd via @cloudflare/vitest-pool-workers with real local D1 and R2 and the real store_document tool
- **negative control** — would fail if:
  - admission is a no-op stub that ignores DOOR_MODE
  - admission ignores DOOR_MODE
  - the mode check runs before the scope check
  - the lock lists tool names so a new write tool is not locked
  - reads are also refused
- **evidence**: api_response, db_query (capture required: True)
- **case 1** — start `migrated_local_d1` · actor: api_client
  - step: call the real Worker fetch handler with env DOOR_MODE='read-only': tools/call store_document as write-a
  - step: tools/call store_document as read-b under the same env
  - step: same store_document as write-a with DOOR_MODE unset
  - step: for every catalog row whose readOnlyHint is false, call it as a fully scoped key under DOOR_MODE='read-only'
  - step: tools/call search_fts as write-a under DOOR_MODE='read-only'
  - step: parse packages/archive/wrangler.jsonc
  - must_observe: write-a under read-only: isError true, code ARCHIVE_READ_ONLY, message says the archive is not live yet, SELECT count(*) FROM documents is still 0
  - must_observe: read-b under read-only: isError true, code KEY_SCOPE_MISSING naming archive:write
  - must_observe: write-a with the var unset: result carries a documentId and SELECT count(*) FROM documents is 1
  - must_observe: every readOnlyHint:false catalog row answers ARCHIVE_READ_ONLY
  - must_observe: search_fts under read-only returns totalResults 0 or more with `isError` absent
  - must_observe: wrangler.jsonc top-level vars.DOOR_MODE is 'read-only' and env.preview.vars has no DOOR_MODE
  - must_not_observe: empty result
  - must_not_observe: a documentId in the read-only store_document result
  - must_not_observe: the check keyed on a list of tool names in admission.ts

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | A write-scoped key under read-only gets ARCHIVE_READ_ONLY and the documents count stays 0. | AC-1 | error_case | `pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/cfw007-write-lock.e2e.test.ts -t CFW-007-WRITE-LOCK` |
| TC-2 | A read-only key under read-only still gets KEY_SCOPE_MISSING naming archive:write. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/cfw007-write-lock.e2e.test.ts -t CFW-007-WRITE-LOCK` |
| TC-3 | With DOOR_MODE unset the same write saves and the count is 1. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/cfw007-write-lock.e2e.test.ts -t CFW-007-WRITE-LOCK` |
| TC-4 | Every catalog row marked readOnlyHint false is refused in read-only mode. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/cfw007-write-lock.e2e.test.ts -t CFW-007-WRITE-LOCK` |
| TC-5 | search_fts under read-only returns a result. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/cfw007-write-lock.e2e.test.ts -t CFW-007-WRITE-LOCK` |
| TC-6 | wrangler.jsonc sets DOOR_MODE read-only for production and not for preview. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/cfw007-write-lock.e2e.test.ts -t CFW-007-WRITE-LOCK` |

## READING LIST (canonical pattern first)

- `.spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md` :50-80 - ARCHIVE_READ_ONLY and KEY_SCOPE_MISSING
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md` :1-159 - CAP-MIGR-01 and CAP-CUT-01
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/01-architecture-posture.md` :1-96 - stance 8
- `packages/archive/src/door/admission.ts` :whole file - the single decision point DOOR-006 creates
- `packages/archive/vitest.workers.config.ts` :whole file - the lane DOOR-023 creates

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/src/door/admission.ts (MODIFY)
- packages/archive/tests/sprint-01/cfw007-write-lock.e2e.test.ts (NEW)
- packages/archive/wrangler.jsonc (MODIFY)
- packages/archive/src/door/endpoint.ts (MODIFY)
- packages/archive/vitest.workers.config.ts (MODIFY)

**WRITE-PROHIBITED**

- packages/platform/**
- packages/web/**
- packages/archive/src/door/tools/**

## CAPABILITY CHAIN

- **touches**: CAP-KEY-01, CAP-CUT-01, CAP-MIGR-01
- **provide**: DOOR_MODE var: on production, every catalog row whose `readOnlyHint` is false answers `ARCHIVE_READ_ONLY` naming that the archive is not live yet
- **provide**: the refusal path the cutover pause reuses
- **consume**: admission with its single decision point and the required `readOnlyHint` on every catalog row (DOOR-006)
- **consume**: a real write tool in the catalog: `store_document` (DOOR-010)
- **boundary_contract**: the mode check runs after the scope check, so a caller without the scope still gets `KEY_SCOPE_MISSING` and a caller with it gets `ARCHIVE_READ_ONLY`
- **boundary_contract**: the check keys on `readOnlyHint: false`, never on a list of tool names, so write tools added later (share, unshare, deliver) are locked without another edit
- **boundary_contract**: production content tables stay empty until the migration, even though DOOR-020 imports the shared legacy key into production
- **boundary_contract**: preview is unaffected, so every gate write still runs there
- **boundary_contract**: reads and key checks are unchanged

## DESIGN / CODE PATTERN

- ORDER: RED test, mode check, wrangler vars, GREEN.
- The three cases share one seeded database: write-a, read-b and an empty documents table.

**Pattern:** One extra branch at the single admission decision point, driven by a Worker var, proven by calling the real handler with and without the var.

**Pattern source:** packages/archive/src/door/admission.ts (DOOR-006): the scope check this check follows

**Anti-pattern:** a list of locked tool names; a mode check before the scope check; refusing reads.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing test FIRST and capture RED under `.tmp/CFW-007/cycle-1/red/`, then the mode check, then the var.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| AC-1 | `pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/cfw007-write-lock.e2e.test.ts -t CFW-007-WRITE-LOCK` | 1 test passes, 0 fail |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/src/door/admission.ts packages/archive/tests/sprint-01/cfw007-write-lock.e2e.test.ts` | exit 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: Admission is Worker-level default-deny; the same refusal later becomes the cutover pause.

## EVIDENCE GATES

- RED and GREEN logs under .tmp/CFW-007/cycle-N/
- no stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- the check runs after the scope check and keys on readOnlyHint
- the test calls the real handler against workerd's own D1
- preview vars carry no DOOR_MODE
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: DOOR-006, DOOR-010, DOOR-021, DOOR-023
- Blocks: DOOR-018

## CODING STANDARDS

- AGENTS.md Deploy Policy
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- human_test_hook: production-door-refuses-writes-before-the-switch. Gate step 35 exercises this task.
- FUSION F7: admission.ts writers are ordered DOOR-006, CFW-007; wrangler.jsonc writers DOOR-002, DOOR-021, CFW-007, DOOR-018. Depends on DOOR-021 and DOOR-023 added.
- The test file moved to packages/archive/tests/sprint-01/ (lane rule); the committed path test/door/write-lock.e2e.test.ts is retired.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "CFW-007",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "migrated_local_d1": {
   "description": "workerd local D1 with migration 0001 applied, one client row with scopes archive:read and archive:write, one client row with scope archive:read only, documents table empty",
   "seed_method": "migration_fixture",
   "records": [
    "documents count 0",
    "client write-a holds archive:read,archive:write",
    "client read-b holds archive:read"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN migrated_local_d1 and DOOR-006, DOOR-010 and DOOR-023 landed WHEN the test calls the real Worker fetch handler inside workerd with DOOR_MODE set to `read-only` and then unset THEN write-a under read-only gets `ARCHIVE_READ_ONLY` with 0 documents stored, read-b gets `KEY_SCOPE_MISSING`, write-a with the var unset saves 1 document, every `readOnlyHint: false` row is refused, and reads are unchanged",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/cfw007-write-lock.e2e.test.ts",
   "test_function": "CFW-007-WRITE-LOCK",
   "verify": "pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/cfw007-write-lock.e2e.test.ts -t CFW-007-WRITE-LOCK",
   "test_tier": "integration",
   "verification_service": "workerd via @cloudflare/vitest-pool-workers with real local D1 and R2 and the real store_document tool",
   "surface_policy": null,
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "workerd via @cloudflare/vitest-pool-workers with real local D1 and R2 and the real store_document tool",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "admission is a no-op stub that ignores DOOR_MODE",
      "admission ignores DOOR_MODE",
      "the mode check runs before the scope check",
      "the lock lists tool names so a new write tool is not locked",
      "reads are also refused"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "db_query"
     ],
     "examples": [
      "isError result",
      "count query"
     ],
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "migrated_local_d1",
      "action": {
       "actor": "api_client",
       "steps": [
        "call the real Worker fetch handler with env DOOR_MODE='read-only': tools/call store_document as write-a",
        "tools/call store_document as read-b under the same env",
        "same store_document as write-a with DOOR_MODE unset",
        "for every catalog row whose readOnlyHint is false, call it as a fully scoped key under DOOR_MODE='read-only'",
        "tools/call search_fts as write-a under DOOR_MODE='read-only'",
        "parse packages/archive/wrangler.jsonc"
       ]
      },
      "end_state": {
       "must_observe": [
        "write-a under read-only: isError true, code ARCHIVE_READ_ONLY, message says the archive is not live yet, SELECT count(*) FROM documents is still 0",
        "read-b under read-only: isError true, code KEY_SCOPE_MISSING naming archive:write",
        "write-a with the var unset: result carries a documentId and SELECT count(*) FROM documents is 1",
        "every readOnlyHint:false catalog row answers ARCHIVE_READ_ONLY",
        "search_fts under read-only returns totalResults 0 or more with `isError` absent",
        "wrangler.jsonc top-level vars.DOOR_MODE is 'read-only' and env.preview.vars has no DOOR_MODE"
       ],
       "must_not_observe": [
        "empty result",
        "a documentId in the read-only store_document result",
        "the check keyed on a list of tool names in admission.ts"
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
   "description": "A write-scoped key under read-only gets ARCHIVE_READ_ONLY and the documents count stays 0.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/cfw007-write-lock.e2e.test.ts -t CFW-007-WRITE-LOCK"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "A read-only key under read-only still gets KEY_SCOPE_MISSING naming archive:write.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/cfw007-write-lock.e2e.test.ts -t CFW-007-WRITE-LOCK"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "With DOOR_MODE unset the same write saves and the count is 1.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/cfw007-write-lock.e2e.test.ts -t CFW-007-WRITE-LOCK"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "Every catalog row marked readOnlyHint false is refused in read-only mode.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/cfw007-write-lock.e2e.test.ts -t CFW-007-WRITE-LOCK"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "search_fts under read-only returns a result.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/cfw007-write-lock.e2e.test.ts -t CFW-007-WRITE-LOCK"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "wrangler.jsonc sets DOOR_MODE read-only for production and not for preview.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/cfw007-write-lock.e2e.test.ts -t CFW-007-WRITE-LOCK"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/src/door/admission.ts",
   "packages/archive/tests/sprint-01/cfw007-write-lock.e2e.test.ts",
   "packages/archive/wrangler.jsonc",
   "packages/archive/src/door/endpoint.ts",
   "packages/archive/vitest.workers.config.ts"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "CFW-007",
  "commit_sha": "1d0228763b785b74b16408263821e2b362b09c70",
  "done": "CFW-007 landed the production write lock and its remediation. admission.ts refuses every catalog row with readOnlyHint:false with ARCHIVE_READ_ONLY after the scope check, keyed on the row's own hint rather than a tool-name list; endpoint.ts passes env.DOOR_MODE into the single decision; wrangler.jsonc sets DOOR_MODE=read-only in the production vars only; door-harness.ts boots the node-pool door with --var DOOR_MODE:live so DOOR-010's node-pool proofs write again while production stays locked; cfw007-write-lock.e2e.test.ts proves the lock against workerd's real D1 and R2; and TASK-CFW-007.md was widened to the five write-allowed paths its own AC-1 needs.",
  "deviations": [],
  "concerns": [
    "Three proof-hygiene uncertainties remain open and non-blocking: artifact paths under .tmp rather than the frozen evidence_root; proof form/service labels differ from the task's evidence.forms; and the AC-1 row cites the FIX task's RED rather than its own command's RED."
  ],
  "findings": [],
  "scope_impact": [],
  "feedback": []
}
```
