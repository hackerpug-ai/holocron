# CLI-101 — Complete `holo clients list`: what each client may do and when it was last used

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Sequence: 1 · Wave: F
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 2 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: f98af3e9fbe065ce514729c735776e33b3bfbfea
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** After DOOR-007, `holo clients list` shows a name and a key hint only. The operator cannot see what each client may do or when it was last used.

**Why it matters.** UC-CLIENT-01's first criterion is that the operator lists every authorized client with its name, what it may do and when it was last used. Gate steps 1, 6, 26, 33 and 36 read this table.

**Current.** At HEAD 4f6ff66ec there is no `clients` group. Once DOOR-007 lands, `list` prints the `door:` line and the NAME and KEY columns.

**Desired.** The full table: the header `NAME  MAY  LAST USED  KEY  REVOKED`, scopes in plain words in one fixed order, `never` or a UTC time, the stored hint, and a UTC date for a revoked client.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: print `door: <url>` first, then the header `NAME  MAY  LAST USED  KEY  REVOKED`, with at least two spaces between columns
- MUST: word the scopes in the fixed order `read` (`archive:read`), `write` (`archive:write`), `share` (`share:manage`), `request research` (`research:request`), `deliver research` (`research:operate`), joined by `, `; print `none` for an empty set
- MUST: print `never` for a null `last_used_at` and `YYYY-MM-DD HH:MM UTC` otherwise; print `YYYY-MM-DD` under REVOKED for a revoked row and nothing for an active one
- MUST: list every row of `client_keys`, ordered by `created_at` then `name`
- NEVER: print a secret, a `key_hash` or a raw scope string such as `archive:read` in the table
- NEVER: edit holo.ts: the group has parsed its own arguments since DOOR-007
- NEVER: write a client row by SQL in the test, mock wrangler, or skip the test
- STRICTLY: DOOR-007's flow test stays green: it reads the `tablet-reader` row and its hint, not the header
- STRICTLY: the test title starts with the token `FLOW-CLIENT01-list-clients`

## SPECIFICATION

**Objective:** Show the operator every client with its name, what it may do in plain words, when it was last used, its masked key hint and its revoked date.

**Success state:** After three issues with different scope sets, `holo clients list --local` exits 0, prints a `door:` line ending `/mcp` and the header `NAME  MAY  LAST USED  KEY  REVOKED`, then three rows with MAY `read, write, share, request research`, `read` and `read, deliver research`, LAST USED `never`, and each client's own hint. A client issued with scopes typed out of order shows them in the fixed order.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **three_issued_clients** (cli): a run-scoped local archive on which the real CLI issued three clients with different scope sets
  - `holo clients issue list-agent --scopes archive:read,archive:write,share:manage,research:request --local` exited 0
  - `holo clients issue list-reader --scopes archive:read --local` exited 0
  - `holo clients issue list-fulcrum --scopes archive:read,research:operate --local` exited 0
  - no door call has used any of the 3 keys
- **scrambled_scope_client** (cli): a run-scoped local archive on which the real CLI issued one client with its scopes typed out of order
  - `holo clients issue list-mixed --scopes research:operate,share:manage,archive:read --local` exited 0

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — the list shows every client with its scopes in plain words and its last use

**GIVEN** a run-scoped local archive on which the real CLI issued `list-agent`, `list-reader` and `list-fulcrum` with three different scope sets, none used at the door  
**WHEN** the operator runs `holo clients list --local` from outside the repository  
**THEN** exit code 0; the first line starts `door: ` and ends `/mcp`; the header reads `NAME  MAY  LAST USED  KEY  REVOKED` with columns at least 2 spaces apart; the 3 rows show MAY `read, write, share, request research`, `read` and `read, deliver research`; LAST USED reads `never` on all 3; KEY reads `holo_…` plus the last 4 characters of that client's own secret; no secret and no raw scope string appears; a client issued with `research:operate,share:manage,archive:read` shows MAY `read, share, deliver research`

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `FLOW-CLIENT01-list-clients` |
| Test file | `packages/archive/tests/sprint-01/cli-list-clients.test.ts` |
| Test function | `FLOW-CLIENT01-list-clients` |
| Tier | `e2e` |
| Verification service | the real `holo` binary (bin/holo on bun), the real wrangler 4.127.1 binary, and a run-scoped local D1 database migrated by packages/archive/migrations/0001_door_v1.sql |
| Surface policy | `.spec/e2e-policy/operator-cli-surface.json` |
| Verify | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-list-clients.test.ts -t FLOW-CLIENT01-list-clients` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real `holo` binary (bin/holo on bun), the real wrangler 4.127.1 binary, and a run-scoped local D1 database migrated by packages/archive/migrations/0001_door_v1.sql
- **negative control** — would fail if:
  - `list` is disconnected from D1 and prints a static header with no rows
  - the MAY column prints the stored scope strings unchanged instead of the plain words
  - the scope order is hardcoded to the order the operator typed
  - a client row is omitted from the table
- **evidence**: stdout (capture required: True)
- **build proof**: anything that proves every client row in D1 reaches the operator's terminal with its name, its scopes worded for a person in one fixed order, its last use, a masked hint and its revoked date
- **case 1** — start `three_issued_clients` · actor: cli_user
  - step: run `holo clients list --local` from a directory outside the repository
  - must_observe: exit code 0 and the first stdout line starts `door: ` and ends `/mcp`
  - must_observe: the header line reads `NAME  MAY  LAST USED  KEY  REVOKED`, columns at least 2 spaces apart
  - must_observe: 3 client rows: `list-agent` with MAY `read, write, share, request research`, `list-reader` with MAY `read`, `list-fulcrum` with MAY `read, deliver research`
  - must_observe: LAST USED reads `never` on all 3 rows, and KEY reads `holo_…` followed by the last 4 characters of that client's own secret
  - must_not_observe: any of the 3 issued secrets
  - must_not_observe: an empty table: 0 client rows under the header
  - must_not_observe: a raw scope string such as `archive:read` in the MAY column
- **case 2** — start `scrambled_scope_client` · actor: cli_user
  - step: run `holo clients list --local`
  - must_observe: the `list-mixed` row shows MAY `read, share, deliver research`: the fixed order, not the order typed
  - must_not_observe: MAY `deliver research, share, read`
  - must_not_observe: no row for `list-mixed`

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The header line equals `NAME  MAY  LAST USED  KEY  REVOKED` when `holo clients list --local` runs. | AC-1 | happy_path | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-list-clients.test.ts -t FLOW-CLIENT01-list-clients` |
| TC-2 | The `list-fulcrum` row shows MAY `read, deliver research` when the client holds `archive:read,research:operate`. | AC-1 | happy_path | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-list-clients.test.ts -t FLOW-CLIENT01-list-clients` |
| TC-3 | LAST USED reads `never` on a row when no door call has used that key. | AC-1 | happy_path | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-list-clients.test.ts -t FLOW-CLIENT01-list-clients` |
| TC-4 | The `list-mixed` row shows MAY `read, share, deliver research` when its scopes were typed as `research:operate,share:manage,archive:read`. | AC-1 | edge_case | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-list-clients.test.ts -t FLOW-CLIENT01-list-clients` |

## READING LIST (canonical pattern first)

- .spec/scenarios/uc-client-01/FLOW-CLIENT01-list-clients.scenario.md :1-13 — the locked flow this record owns
- .spec/prds/archive-fulcrum-split/ROADMAP.md :100-105 — gate steps 1 and 6: the header text, the MAY wording per scope set, `never`, the masked hint
- .spec/prds/archive-fulcrum-split/ROADMAP.md :125-132 — gate steps 26 and 33: a UTC last-used time and a UTC revoked date in the same table
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md :23-23 — client_keys columns the table reads
- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md :66-66 — T-CLIENT-001: every client with name, scopes and last-used time
- packages/platform/src/cli/holo.ts :1605-1620 — where DOOR-007 hands `clients …` to commands/clients.ts, the file this record edits

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/cli/commands/clients.ts (MODIFY)
- packages/archive/tests/sprint-01/cli-list-clients.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/cli/holo.ts — not needed since DOOR-007
- packages/archive/src/** and packages/archive/tests/harness/**
- packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts — DOOR-007's flow test stays unchanged
- .spec/e2e-policy/** — written with the plan

## CAPABILITY CHAIN

- **touches**: CAP-KEY-01
- **prd**: UC-CLIENT-01, T-CLIENT-001, 04-api-design.md (Client identity and key lifecycle), 03-data-schema.md (client_keys)
- **provide**: `holo clients list` in full: the `door: <url>` line, then the columns `NAME  MAY  LAST USED  KEY  REVOKED`
- **provide**: the scope wording, in one fixed order: `read`, `write`, `share`, `request research`, `deliver research`, and `none` for an empty set
- **provide**: `never` for an unused key, a UTC time for a used one, and a UTC date under REVOKED
- **consume**: the self-parsing `clients` group, its D1 access and its first `list` (DOOR-007)
- **consume**: client_keys columns `scopes`, `last_used_at`, `key_hint`, `revoked_at` (DOOR-003)
- **consume**: `holo()` and the lane config (CLI-102); `createLocalArchive()` (DOOR-016)
- **boundary_contract**: `list` never prints a secret or a `key_hash`
- **boundary_contract**: KEY prints the stored `key_hint` unchanged, so a row made by `import-legacy` reads `imported` with no change here (DOOR-020 relies on this)
- **boundary_contract**: dates and times are UTC, read from D1, never from the laptop clock

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/05-uc-client.md (UC-CLIENT-01, criterion 1)
- .spec/prds/archive-fulcrum-split/ROADMAP.md (gate steps 1, 6, 26 and 33)

**Interaction notes**

- ONE SELECT over `client_keys` through DOOR-007's wrangler child process; format in the CLI, not in SQL.
- WIDTHS: pad each column to its longest cell plus two spaces, so cells that hold single spaces (`LAST USED`, `read, write`) stay readable.
- `none` cannot be made by `issue`, which refuses an empty scope set. Build the word here; DOOR-020's `import-legacy --scopes none` test is its first proof.
- A real last-used time and a real revoked date are proven by DOOR-008 and by the journey in DOOR-017, where the door and `revoke` exist. This flow proves `never` and the wording.

**Pattern:**

```ts
const WORDS: Array<[scope: string, word: string]> = [
  ['archive:read', 'read'],
  ['archive:write', 'write'],
  ['share:manage', 'share'],
  ['research:request', 'request research'],
  ['research:operate', 'deliver research'],
];

const may = (scopes: string[]): string =>
  WORDS.filter(([scope]) => scopes.includes(scope)).map(([, word]) => word).join(', ') || 'none';
```

**Pattern source:** `packages/platform/src/cli/commands/clients.ts (DOOR-007's `list`, which this task widens)`

**Anti-pattern:** printing scopes in the order they were typed or stored; a local-time date; a second SELECT per row; reading the laptop clock; changing the KEY column's text; editing DOOR-007's flow test to keep it green.

## AGENT INSTRUCTIONS (TDD Flow)

Write `cli-list-clients.test.ts` first: issue the clients with `holo()`, then read `list`. Capture its RED with `run_flow.py --expect red` on DOOR-007's two-column `list`: the header assertion fails. Then widen `list` and turn the flow GREEN. Re-run DOOR-007's flow command unchanged before you finish.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (flow, on DOOR-007's `list`) | `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone --flow FLOW-CLIENT01-list-clients --expect red` | the run fails: the header `NAME  MAY  LAST USED  KEY  REVOKED` is absent; the capture is saved as the flow's red_proof |
| GREEN (AC-1, locked run_cmd) | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-list-clients.test.ts -t FLOW-CLIENT01-list-clients` | exit 0 |
| DOOR-007's flow unmodified | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts -t FLOW-CLIENT01-issue-secret-once` | exit 0 |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/cli/commands/clients.ts packages/archive/tests/sprint-01/cli-list-clients.test.ts` | exit 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: Same owner as DOOR-007: the `clients` group lives in packages/platform.

## EVIDENCE GATES

- the flow's RED capture and GREEN evidence under `.tmp/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/e2e-evidence/`
- the captured `list` output from the GREEN run
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- The clients in the test are issued through the real CLI; no row is written by SQL
- The MAY order is fixed and proven by the out-of-order case
- No secret, hash or raw scope string appears in the output; DOOR-007's flow still passes unchanged

## DEPENDENCIES

- Depends on: DOOR-007
- Blocks: DOOR-008

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

This task is the second half of the committed DOOR-007, added in the verification round because one task owns one happy path. Gate steps 1, 6, 26, 33 and 36 gain this id. `commands/clients.ts` has one writer per wave: DOOR-007, then this task, then DOOR-008, then DOOR-020.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "CLI-101",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "three_issued_clients": {
   "description": "a run-scoped local archive on which the real CLI issued three clients with different scope sets",
   "seed_method": "cli",
   "records": [
    "`holo clients issue list-agent --scopes archive:read,archive:write,share:manage,research:request --local` exited 0",
    "`holo clients issue list-reader --scopes archive:read --local` exited 0",
    "`holo clients issue list-fulcrum --scopes archive:read,research:operate --local` exited 0",
    "no door call has used any of the 3 keys"
   ]
  },
  "scrambled_scope_client": {
   "description": "a run-scoped local archive on which the real CLI issued one client with its scopes typed out of order",
   "seed_method": "cli",
   "records": [
    "`holo clients issue list-mixed --scopes research:operate,share:manage,archive:read --local` exited 0"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN a run-scoped local archive on which the real CLI issued `list-agent`, `list-reader` and `list-fulcrum` with three different scope sets, none used at the door WHEN the operator runs `holo clients list --local` from outside the repository THEN exit code 0; the first line starts `door: ` and ends `/mcp`; the header reads `NAME  MAY  LAST USED  KEY  REVOKED` with columns at least 2 spaces apart; the 3 rows show MAY `read, write, share, request research`, `read` and `read, deliver research`; LAST USED reads `never` on all 3; KEY reads `holo_\u2026` plus the last 4 characters of that client's own secret; no secret and no raw scope string appears; a client issued with `research:operate,share:manage,archive:read` shows MAY `read, share, deliver research`",
   "maps_to_ac": null,
   "flow_ref": "FLOW-CLIENT01-list-clients",
   "test_file": "packages/archive/tests/sprint-01/cli-list-clients.test.ts",
   "test_function": "FLOW-CLIENT01-list-clients",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-list-clients.test.ts -t FLOW-CLIENT01-list-clients",
   "test_tier": "e2e",
   "verification_service": "the real `holo` binary (bin/holo on bun), the real wrangler 4.127.1 binary, and a run-scoped local D1 database migrated by packages/archive/migrations/0001_door_v1.sql",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-cli-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real `holo` binary (bin/holo on bun), the real wrangler 4.127.1 binary, and a run-scoped local D1 database migrated by packages/archive/migrations/0001_door_v1.sql",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "`list` is disconnected from D1 and prints a static header with no rows",
      "the MAY column prints the stored scope strings unchanged instead of the plain words",
      "the scope order is hardcoded to the order the operator typed",
      "a client row is omitted from the table"
     ]
    },
    "evidence": {
     "forms": [
      "stdout"
     ],
     "examples": [
      "captured stdout of `holo clients list --local` after the three issues"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves every client row in D1 reaches the operator's terminal with its name, its scopes worded for a person in one fixed order, its last use, a masked hint and its revoked date",
     "examples": [
      "one SELECT over client_keys through the wrangler child process",
      "a scope-to-words table in the order read, write, share, request research, deliver research",
      "columns padded so at least two spaces separate them"
     ]
    },
    "cases": [
     {
      "start_ref": "three_issued_clients",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `holo clients list --local` from a directory outside the repository"
       ]
      },
      "end_state": {
       "must_observe": [
        "exit code 0 and the first stdout line starts `door: ` and ends `/mcp`",
        "the header line reads `NAME  MAY  LAST USED  KEY  REVOKED`, columns at least 2 spaces apart",
        "3 client rows: `list-agent` with MAY `read, write, share, request research`, `list-reader` with MAY `read`, `list-fulcrum` with MAY `read, deliver research`",
        "LAST USED reads `never` on all 3 rows, and KEY reads `holo_\u2026` followed by the last 4 characters of that client's own secret"
       ],
       "must_not_observe": [
        "any of the 3 issued secrets",
        "an empty table: 0 client rows under the header",
        "a raw scope string such as `archive:read` in the MAY column"
       ]
      }
     },
     {
      "start_ref": "scrambled_scope_client",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `holo clients list --local`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the `list-mixed` row shows MAY `read, share, deliver research`: the fixed order, not the order typed"
       ],
       "must_not_observe": [
        "MAY `deliver research, share, read`",
        "no row for `list-mixed`"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "The header line equals `NAME  MAY  LAST USED  KEY  REVOKED` when `holo clients list --local` runs.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-list-clients.test.ts -t FLOW-CLIENT01-list-clients"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The `list-fulcrum` row shows MAY `read, deliver research` when the client holds `archive:read,research:operate`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-list-clients.test.ts -t FLOW-CLIENT01-list-clients"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "LAST USED reads `never` on a row when no door call has used that key.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-list-clients.test.ts -t FLOW-CLIENT01-list-clients"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The `list-mixed` row shows MAY `read, share, deliver research` when its scopes were typed as `research:operate,share:manage,archive:read`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-list-clients.test.ts -t FLOW-CLIENT01-list-clients"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/platform/src/cli/commands/clients.ts",
   "packages/archive/tests/sprint-01/cli-list-clients.test.ts"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "CLI-101",
  "commit_sha": "f98af3e9fbe065ce514729c735776e33b3bfbfea",
  "done": "CLI-101 widens `holo clients list` from DOOR-007's two-column NAME/KEY table to the full NAME / MAY / LAST USED / KEY / REVOKED table. `packages/platform/src/cli/commands/clients.ts` now runs one SELECT over `client_keys` ordered by `created_at` then `name`, and does all formatting in the CLI: MAY words each scope in one fixed order (read, write, share, request research, deliver research) and says `none` for an empty set; LAST USED says `never` or cuts the stored ISO-8601 UTC value into `YYYY-MM-DD HH:MM UTC` (the laptop clock is never read); REVOKED prints the stored UTC date or nothing; KEY prints the stored `key_hint` unchanged so import-legacy rows still read `imported`; columns are padded to their longest cell plus two spaces. An unwordable scopes value fails closed instead of printing a wrong answer. The new flow test `packages/archive/tests/sprint-01/cli-list-clients.test.ts` issues all its clients through the real `bin/holo` on a run-scoped local D1 migrated by `0001_door_v1.sql`, reads the real `wrangler` child output, writes no client row, and writes its evidence artifact from what the run observed. RED was captured on DOOR-007's list (header lacked MAY/LAST USED/REVOKED); GREEN passes, DOOR-007's own flow test still passes unchanged, and the full CLI lane is 3 files / 6 tests green.",
  "deviations": [],
  "concerns": [
    "The worktree needs `packages/platform/node_modules` (symlinked from the primary checkout) for the `platform-typecheck` commit hook to resolve the package's own dependency versions; without it the hook fails on pre-existing AI SDK type mismatches in `src/inference/telemetry.ts` (proven identical at clean HEAD, evidence in red/platform-typecheck-at-head.log)."
  ],
  "findings": [],
  "scope_impact": [
    {
      "target": "CLI-101",
      "found": "`list` printed `door: …` plus a two-column `NAME  KEY` table from `SELECT name, key_hint … ORDER BY name ASC`; the operator could not see scopes, last use or revocation.",
      "change": "`list` now runs one SELECT over `name, scopes, key_hint, last_used_at, revoked_at` ordered by `created_at ASC, name ASC` and formats five padded columns in the CLI (MAY words in a fixed order with `none`, `never`/UTC time, unchanged hint, UTC revoked date), failing closed on a scopes value it cannot word."
    },
    {
      "target": "packages/archive/tests/sprint-01/cli-list-clients.test.ts",
      "found": "No test covered the widened table; only DOOR-007's two-column assertions existed.",
      "change": "New e2e flow `FLOW-CLIENT01-list-clients` with two cases: three clients issued through the real CLI (MAY `read, write, share, request research` / `read` / `read, deliver research`, LAST USED `never`, own hint, no secret or raw scope anywhere) and one client typed as `research:operate,share:manage,archive:read` showing MAY `read, share, deliver research`; it writes the flow's evidence artifact from the observed run."
    }
  ],
  "feedback": []
}
```
