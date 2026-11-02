# DOOR-007 — Add `holo clients issue`, with the `list` read-back that shows the masked hint

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Sequence: 1 · Wave: E
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: 5f7441646c0974052454b944b21851f4a3f3f404
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** No client can be issued. `bin/holo clients list` prints `unknown command: $args.command` and exits 2, and `--env`, `--scopes` and `--local` each end in `unknown flag` because the global parser in holo.ts rejects every flag it does not list.

**Why it matters.** UC-CLIENT-01 starts here: gate steps 2 to 4 issue the three gate clients, step 6 reads their hints, and step 32 checks that a caller without the account credential changes nothing. DOOR-005's door proofs also make their clients with this command.

**Current.** At HEAD 4f6ff66ec there is no `commands/clients.ts`. holo.ts parses all flags before dispatch (lines 1605-1620) and its default branch prints the literal `$args.command` (line 9278). The device compares four env keys by string equality, with no named client.

**Desired.** A self-parsing `clients` group with `issue` and a first `list`. The secret is printed once after D1 confirms the write; D1 holds its SHA-256 and a hint. A caller without a Cloudflare account credential is refused in words that name Cloudflare authorization.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: hand `clients …` to `commands/clients.ts` in holo.ts before `parseArgs` runs (above line 1606), and fix the default branch's literal `$args.command` at line 9278
- MUST: generate a `holo_`-prefixed secret, store only its SHA-256 hex in `key_hash` and `holo_…` plus its last four characters in `key_hint`, and print the four lines `client:`, `scopes:`, `door:` and `secret:`, each at column one, only after D1 confirms the write
- MUST: run wrangler as a child process from an argv array with piped stdio and its working directory at `packages/archive`: `d1 execute <binding> --json --command <sql>` plus `--remote` (production), `--remote --env <name>`, or `--local` with `--persist-to` when `HOLO_ARCHIVE_PERSIST_TO` is set
- MUST: read a refused active name from `RETURNING name` returning no row: local `--json` output carries `meta: {duration}` only, so a change count cannot be read (measured on wrangler 4.127.1)
- MUST: print `list` as the `door:` line plus the NAME and KEY columns only; CLI-101 adds MAY, LAST USED and REVOKED
- NEVER: store, log or print the secret a second time; `list` and D1 hold the hash and the hint only
- NEVER: accept a scope outside the closed set `archive:read`, `archive:write`, `share:manage`, `research:request`, `research:operate`, or an empty set; never pass unvalidated operator input into SQL
- NEVER: import code from `packages/archive`; read `packages/archive/wrangler.jsonc` as data with `Bun.JSONC.parse`
- NEVER: write a client row by SQL in a test, mock wrangler, or skip a test: the operator-CLI policies refuse all three
- STRICTLY: find the repository from this file's own location (the holo.ts:5721-5722 pattern), never from the working directory or `resolveRepoRoot()`
- STRICTLY: a missing or refused Cloudflare credential ends with a non-zero exit and one stderr line containing `Cloudflare authorization`, never a login prompt
- STRICTLY: each test title starts with its token: `FLOW-CLIENT01-issue-secret-once` or `DOOR-007-unauthorized-management`

## SPECIFICATION

**Objective:** Let the operator issue a named, scoped client key whose secret is shown exactly once, and refuse every caller that holds no Cloudflare account credential.

**Success state:** `holo clients issue tablet-reader --scopes archive:read --local` exits 0 and prints exactly one `secret: holo_…` line; `holo clients list --local` then shows `tablet-reader` with `holo_…` plus the secret's last 4 characters and never the secret; D1 holds the secret's SHA-256. Against preview, four callers without the account credential each exit non-zero naming Cloudflare authorization, and the authorized list is unchanged.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **fresh_local_archive** (cli): a run-scoped local archive state directory, created by the lane harness with the real wrangler binary, with migration 0001 applied and no client issued
  - `wrangler d1 migrations apply --local --persist-to <run dir>` reported 0001_door_v1.sql applied
  - `client_keys` holds 0 rows
  - HOLO_ARCHIVE_PERSIST_TO names the run directory for every `holo clients … --local` call
- **preview_archive_authorized** (cli): the deployed preview archive, `env.preview` in packages/archive/wrangler.jsonc, with migration 0001 applied, read under the operator's Cloudflare credential
  - `holo clients list --env preview` exits 0 under the operator's Cloudflare credential
  - the preview D1 database is `holocron-archive-preview`, apart from production
- **local_client_secrets** (cli): two client secrets the real CLI issued on a fresh local archive: `probe-reader` with archive:read and `probe-fulcrum` with archive:read,research:operate
  - `holo clients issue probe-reader --scopes archive:read --local` printed 1 `secret:` line
  - `holo clients issue probe-fulcrum --scopes archive:read,research:operate --local` printed 1 `secret:` line

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — an issued secret is shown exactly once

**GIVEN** a fresh run-scoped local archive with migration 0001 applied and no client issued  
**WHEN** the operator runs `holo clients issue tablet-reader --scopes archive:read --local` from outside the repository, then `holo clients list --local`, then issues the same active name a second time  
**THEN** the first issue exits 0 and prints `client: tablet-reader`, `scopes: archive:read`, one `door:` line ending `/mcp` and exactly 1 line starting `secret: holo_`; `list` prints 1 `tablet-reader` row whose hint is `holo_…` plus the last 4 characters of that secret, and never the secret; the row's `key_hash` equals the 64-character SHA-256 hex of the secret; the second issue exits with a code of 1 or higher, prints no `secret:` line and leaves `key_hash` unchanged

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `FLOW-CLIENT01-issue-secret-once` |
| Test file | `packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts` |
| Test function | `FLOW-CLIENT01-issue-secret-once` |
| Tier | `e2e` |
| Verification service | the real `holo` binary (bin/holo on bun), the real wrangler 4.127.1 binary, and a run-scoped local D1 database migrated by packages/archive/migrations/0001_door_v1.sql |
| Surface policy | `.spec/e2e-policy/operator-cli-surface.json` |
| Verify | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts -t FLOW-CLIENT01-issue-secret-once` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real `holo` binary (bin/holo on bun), the real wrangler 4.127.1 binary, and a run-scoped local D1 database migrated by packages/archive/migrations/0001_door_v1.sql
- **negative control** — would fail if:
  - the issue command is a no-op that prints a secret but does not persist a client row
  - the stored `key_hash` is a hardcoded or static value instead of the SHA-256 of the printed secret
  - `list` is disconnected from D1 and prints a static table
  - the active-name check is removed, so a second issue overwrites the stored hash
- **evidence**: stdout, db_query (capture required: True)
- **build proof**: anything that proves an issued client's secret reaches the operator once, on stdout, after D1 confirms the write, while D1 and every later command hold only its hash and a masked hint
- **case 1** — start `fresh_local_archive` · actor: cli_user
  - step: run `holo clients issue tablet-reader --scopes archive:read --local` from a directory outside the repository
  - step: run `holo clients list --local`
  - step: read the `tablet-reader` row with `wrangler d1 execute --local --json --command "SELECT name, key_hash, key_hint FROM client_keys"`
  - must_observe: issue exits 0 and stdout holds exactly 1 line starting `secret: holo_`
  - must_observe: stdout holds the lines `client: tablet-reader` and `scopes: archive:read` and 1 line starting `door: ` that ends `/mcp`, each starting at column 1
  - must_observe: `list` prints 1 client row naming `tablet-reader` with the hint `holo_…` followed by the last 4 characters of the issued secret
  - must_observe: the row's `key_hash` == the 64-character SHA-256 hex of the issued secret
  - must_not_observe: the issued secret anywhere in the `list` output or in any `client_keys` column
  - must_not_observe: an empty table: 0 client rows after the issue
  - must_not_observe: `unknown command: $args.command` or `unknown flag: --scopes`
- **case 2** — start `fresh_local_archive` · actor: cli_user
  - step: run `holo clients issue tablet-reader --scopes archive:read --local` and keep the stored `key_hash`
  - step: run the same command a second time while the client is active
  - step: run `holo clients list --local` and read `key_hash` again
  - must_observe: the second issue exits with a code of 1 or higher and names `tablet-reader` as already issued
  - must_observe: `list` still prints exactly 1 row for `tablet-reader`
  - must_observe: `key_hash` after the second run == `key_hash` after the first run
  - must_not_observe: a `secret:` line from the second run
  - must_not_observe: no row at all for `tablet-reader`, or 2 rows with that name

</details>

### AC-2 — only a Cloudflare account credential can change a client row

**GIVEN** the deployed preview archive, readable under the operator's Cloudflare credential, and two client secrets issued on a local archive  
**WHEN** `holo clients issue mgmt-probe-<run> --scopes archive:read --env preview` runs with no credential, then with CLOUDFLARE_API_TOKEN set to `not-a-token`, to the read-only client secret and to the Fulcrum client secret  
**THEN** each of the 4 runs exits with a code of 1 or higher, stderr contains `Cloudflare authorization` and stdout holds no `secret:` line; the authorized `holo clients list --env preview` exits 0 and reads line for line the same before and after, with no `mgmt-probe-<run>` row

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/preview-unauthorized-management.test.ts` |
| Test function | `DOOR-007-unauthorized-management` |
| Tier | `integration` |
| Verification service | the real `holo` binary, the real wrangler 4.127.1 binary, the Cloudflare API, and the preview D1 database `holocron-archive-preview` |
| Surface policy | `None` |
| Verify | `HOLO_CLI_TARGET=preview pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/preview-unauthorized-management.test.ts -t DOOR-007-unauthorized-management` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the real `holo` binary, the real wrangler 4.127.1 binary, the Cloudflare API, and the preview D1 database `holocron-archive-preview`
- **negative control** — would fail if:
  - the credential check is removed and the command reports success from a stub when wrangler is refused
  - the child process stdio is not piped, so wrangler opens its login prompt instead of failing closed
  - a client secret is accepted as management authority and the row is persisted
- **evidence**: stdout, api_response (capture required: True)
- **build proof**: anything that proves only a Cloudflare account credential can change a client row, and that every other caller is refused in words that name Cloudflare authorization
- **case 1** — start `preview_archive_authorized` · actor: cli_user
  - step: record `holo clients list --env preview` under the operator's Cloudflare credential
  - step: run `holo clients issue mgmt-probe-<run> --scopes archive:read --env preview` with HOME and XDG_CONFIG_HOME pointed at an empty directory and CLOUDFLARE_API_TOKEN unset
  - step: record `holo clients list --env preview` under the operator's Cloudflare credential again
  - must_observe: the authorized `list` exits 0 and prints 1 line starting `door: ` that ends `/mcp`
  - must_observe: the unauthorized issue exits with a code of 1 or higher and stderr contains `Cloudflare authorization`
  - must_observe: the second authorized `list` output == the first, line for line
  - must_not_observe: a `secret:` line on stdout
  - must_not_observe: no refusal: exit code 0 from the unauthorized issue
  - must_not_observe: a row named `mgmt-probe-<run>` in the second authorized `list`
- **case 2** — start `local_client_secrets` · actor: cli_user
  - step: run `holo clients issue mgmt-probe-<run> --scopes archive:read --env preview` three times, with CLOUDFLARE_API_TOKEN set in turn to `not-a-token`, to the read-only client secret, and to the Fulcrum client secret
  - step: record `holo clients list --env preview` under the operator's Cloudflare credential
  - must_observe: all 3 runs exit with a code of 1 or higher and each stderr contains `Cloudflare authorization`
  - must_observe: the authorized `list` exits 0 and its rows == the rows recorded before the 3 runs
  - must_not_observe: a `secret:` line from any of the 3 runs
  - must_not_observe: no refusal: exit code 0 from any of the 3 runs
  - must_not_observe: a row named `mgmt-probe-<run>`

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | stdout contains exactly 1 line starting `secret: holo_` when a new name is issued. | AC-1 | happy_path | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts -t FLOW-CLIENT01-issue-secret-once` |
| TC-2 | The stored `key_hash` equals the SHA-256 hex of the printed secret when a new name is issued. | AC-1 | happy_path | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts -t FLOW-CLIENT01-issue-secret-once` |
| TC-3 | The stored `key_hash` is unchanged when an active name is issued a second time. | AC-1 | error | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts -t FLOW-CLIENT01-issue-secret-once` |
| TC-4 | The authorized preview `list` output is unchanged when four unauthorized issues have run. | AC-2 | error | `HOLO_CLI_TARGET=preview pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/preview-unauthorized-management.test.ts -t DOOR-007-unauthorized-management` |

## READING LIST (canonical pattern first)

- packages/platform/src/cli/holo.ts :762-773 — exitUnknownFlag: the global parser exits 2 on `--scopes`, `--env`, `--local` and `--hash`, so `clients …` must be handed off before it runs
- packages/platform/src/cli/holo.ts :1605-1620 — main(): parseArgs runs first; the `clients` hand-off goes above line 1606
- packages/platform/src/cli/holo.ts :9277-9281 — the default branch prints the literal `$args.command`; fix the template
- packages/platform/src/cli/holo.ts :5715-5722 — the repository root derived from this file's own location; reuse this instead of resolveRepoRoot
- packages/platform/src/config/secrets.ts :68-75 — resolveRepoRoot looks for a `services` path segment and falls back to the working directory; do not use it here
- packages/platform/src/cli/commands/fulcrum-reassay.ts :1-26 — the shape of a command module that holo.ts imports lazily
- .fallowrc.jsonc :52-60 — the platform zone may import only fixtures; read packages/archive/wrangler.jsonc as data
- packages/web/wrangler.jsonc :51-60 — the d1_databases and vars shape the archive config will repeat
- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md :27-39 — key lifecycle: secret once, hash stored, CLI writes D1 under a Cloudflare account credential
- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md :66-67 — T-CLIENT-001 and T-CLIENT-002 pass and fail wording
- .spec/scenarios/uc-client-01/FLOW-CLIENT01-issue-secret-once.scenario.md :1-13 — the locked flow this record owns

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/cli/commands/clients.ts (NEW)
- packages/platform/src/cli/holo.ts (MODIFY)
- packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts (NEW)
- packages/archive/tests/sprint-01/preview-unauthorized-management.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/archive/src/** — the door is mcp-planner's
- packages/archive/tests/harness/** — CLI-102's and DOOR-016's
- packages/platform/src/mcp/** and packages/platform/package.json — no gateway change and no new dependency
- packages/web/**
- .spec/e2e-policy/** — written with the plan

## CAPABILITY CHAIN

- **touches**: CAP-KEY-01
- **prd**: UC-CLIENT-01, T-CLIENT-001, T-CLIENT-002, 04-api-design.md (Client identity and key lifecycle), 00-planning-defaults.md (Authority)
- **provide**: `holo clients issue <name> --scopes <list>`: secret shown once, hash and key_hint stored; a revoked name is re-issued in place
- **provide**: `holo clients list` in its first form: the `door: <url>` line, then NAME and KEY (the stored hint)
- **provide**: the key hash rule: SHA-256 hex of the raw key
- **provide**: a self-parsing `clients` command group that later subcommands extend without editing `holo.ts`
- **provide**: one fail-closed line naming Cloudflare authorization when the credential is missing or refused
- **consume**: client_keys table with key_hint (DOOR-003)
- **consume**: the D1 binding name, DOOR_URL per environment and dev.port, read as data from packages/archive/wrangler.jsonc (DOOR-002, DOOR-021)
- **consume**: the wrangler binary the archive package installs, at node_modules/.bin/wrangler (DOOR-002)
- **consume**: the operator's Cloudflare account credential, through wrangler
- **consume**: `holo()`, `d1Rows()` and the lane config (CLI-102); `createLocalArchive()` (DOOR-016)
- **boundary_contract**: only the account-authorized CLI writes client rows, and it writes D1 directly
- **boundary_contract**: the secret is printed once, after D1 confirms the write, and never stored or logged
- **boundary_contract**: issuing a key needs no deploy
- **boundary_contract**: wrangler runs as a child process from an argv array, never a shell string; operator input reaches SQL only after validation, with single quotes doubled
- **boundary_contract**: packages/platform imports no code from packages/archive; the wrangler config is read as data
- **boundary_contract**: the group works from any working directory

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/05-uc-client.md (UC-CLIENT-01)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md (Client identity and key lifecycle)
- .spec/prds/archive-fulcrum-split/ROADMAP.md (gate steps 1 to 4, 6 and 32)

**Interaction notes**

- DOOR LINE: production prints the top-level `vars.DOOR_URL`; `--env <name>` prints `env.<name>.vars.DOOR_URL`; `--local` prints `http://127.0.0.1:<dev.port, or 8787 when absent>/mcp`.
- SQL: wrangler takes literal SQL, so validate first, then inline each value with single quotes doubled. One statement serves a new name and a revoked name; an active name returns no row and is refused. DOOR-008 proves the re-issue branch, because only a real revoke makes a revoked row.
- PREVIEW PROOF: the test file is collected only under `HOLO_CLI_TARGET=preview`. Pass the wrong credentials through the `env` option of `holo()`. The no-credential case points HOME and XDG_CONFIG_HOME at an empty directory and removes CLOUDFLARE_API_TOKEN. The two client secrets come from `holo clients issue … --local` on a local archive.

**Pattern:**

```sql
INSERT INTO client_keys (clientId, name, scopes, key_hash, key_hint, created_at)
VALUES ('<uuid>', '<name>', '<scopes>', '<sha256 hex>', '<hint>', '<utc iso time>')
ON CONFLICT(name) DO UPDATE SET
  key_hash = excluded.key_hash, key_hint = excluded.key_hint,
  scopes = excluded.scopes, revoked_at = NULL
WHERE client_keys.revoked_at IS NOT NULL
RETURNING name;
-- no row returned: the name is active, so refuse and print no secret
```

**Pattern source:** `packages/platform/src/cli/commands/fulcrum-reassay.ts:1-26 (command module shape); packages/platform/src/cli/holo.ts:5715-5722 (root from the file's own location)`

**Anti-pattern:** adding `--scopes`, `--env` or `--local` to the global parser; a shell string for wrangler; printing the secret before the write is confirmed; a client-side change count; `resolveRepoRoot()`; a wrangler dependency in packages/platform; inheriting stdio so wrangler can prompt for a login.

## AGENT INSTRUCTIONS (TDD Flow)

Write `cli-issue-secret-once.test.ts` first, with `createLocalArchive()`, `holo()` and `d1Rows()`. Capture its RED with `run_flow.py --expect red`: it fails on `unknown command: $args.command`. Then build the group, `issue` and the first `list`, and turn the flow GREEN. Next write `preview-unauthorized-management.test.ts`, load the Cloudflare credential from `.env` in the shell (never print it), watch it fail before the fail-closed line exists, and turn it GREEN.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (flow, before the change) | `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone --flow FLOW-CLIENT01-issue-secret-once --expect red` | the run fails on `unknown command: $args.command` and the capture is saved as the flow's red_proof |
| GREEN (AC-1, locked run_cmd) | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts -t FLOW-CLIENT01-issue-secret-once` | exit 0 |
| GREEN (AC-2, needs the Cloudflare credential) | `HOLO_CLI_TARGET=preview pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/preview-unauthorized-management.test.ts -t DOOR-007-unauthorized-management` | exit 0; without the credential the test fails closed, it does not skip |
| unknown-command text | `./bin/holo nosuchcommand` | prints `unknown command: nosuchcommand` and exits 2 |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/cli/commands/clients.ts packages/platform/src/cli/holo.ts packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts packages/archive/tests/sprint-01/preview-unauthorized-management.test.ts` | exit 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: The `holo` CLI lives in packages/platform, the mastra suite's package. mcp-implementer keeps the door half of CAP-KEY-01.

## EVIDENCE GATES

- the flow's RED capture and GREEN evidence under `.tmp/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/e2e-evidence/`
- RED and GREEN logs of AC-2 under `.tmp/DOOR-007/cycle-N/`, with no credential value in any log
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- AC-1 runs the real `holo` binary and the real wrangler on a migrated local D1; AC-2 reaches the real Cloudflare API and the preview database
- The secret appears once on stdout and nowhere else: not in `list`, not in D1, not in a log
- Every SQL value is validated before it is inlined; wrangler is spawned from an argv array
- security-reviewer and mcp-reviewer also review the secret generation, the stored hash and hint, and the SQL handed to wrangler

## DEPENDENCIES

- Depends on: DOOR-003, CLI-102
- Blocks: CLI-101, DOOR-005

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

This task was split in the verification round: CLI-101 completes `list`. The two core flows need each other (the issue flow reads a later `list`; a list test can only be seeded through the real `issue`), so the first `list` here prints the `door:` line and the NAME and KEY columns only. The unauthorized-management proof moved here from DOOR-017, because this task builds the fail-closed path. BLOCKER TO NAME: AC-2 needs the operator's Cloudflare credential with D1 access (`CLOUDFLARE_API_TOKEN` in `.env`, loaded explicitly, or a wrangler login) and migration 0001 on the preview database (DOOR-003). DOOR-005's door proofs read exactly one `secret:` line and `--local` with HOLO_ARCHIVE_PERSIST_TO; keep both as written.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DOOR-007",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "fresh_local_archive": {
   "description": "a run-scoped local archive state directory, created by the lane harness with the real wrangler binary, with migration 0001 applied and no client issued",
   "seed_method": "cli",
   "records": [
    "`wrangler d1 migrations apply --local --persist-to <run dir>` reported 0001_door_v1.sql applied",
    "`client_keys` holds 0 rows",
    "HOLO_ARCHIVE_PERSIST_TO names the run directory for every `holo clients \u2026 --local` call"
   ]
  },
  "preview_archive_authorized": {
   "description": "the deployed preview archive, `env.preview` in packages/archive/wrangler.jsonc, with migration 0001 applied, read under the operator's Cloudflare credential",
   "seed_method": "cli",
   "records": [
    "`holo clients list --env preview` exits 0 under the operator's Cloudflare credential",
    "the preview D1 database is `holocron-archive-preview`, apart from production"
   ]
  },
  "local_client_secrets": {
   "description": "two client secrets the real CLI issued on a fresh local archive: `probe-reader` with archive:read and `probe-fulcrum` with archive:read,research:operate",
   "seed_method": "cli",
   "records": [
    "`holo clients issue probe-reader --scopes archive:read --local` printed 1 `secret:` line",
    "`holo clients issue probe-fulcrum --scopes archive:read,research:operate --local` printed 1 `secret:` line"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN a fresh run-scoped local archive with migration 0001 applied and no client issued WHEN the operator runs `holo clients issue tablet-reader --scopes archive:read --local` from outside the repository, then `holo clients list --local`, then issues the same active name a second time THEN the first issue exits 0 and prints `client: tablet-reader`, `scopes: archive:read`, one `door:` line ending `/mcp` and exactly 1 line starting `secret: holo_`; `list` prints 1 `tablet-reader` row whose hint is `holo_\u2026` plus the last 4 characters of that secret, and never the secret; the row's `key_hash` equals the 64-character SHA-256 hex of the secret; the second issue exits with a code of 1 or higher, prints no `secret:` line and leaves `key_hash` unchanged",
   "maps_to_ac": null,
   "flow_ref": "FLOW-CLIENT01-issue-secret-once",
   "test_file": "packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts",
   "test_function": "FLOW-CLIENT01-issue-secret-once",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts -t FLOW-CLIENT01-issue-secret-once",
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
      "the issue command is a no-op that prints a secret but does not persist a client row",
      "the stored `key_hash` is a hardcoded or static value instead of the SHA-256 of the printed secret",
      "`list` is disconnected from D1 and prints a static table",
      "the active-name check is removed, so a second issue overwrites the stored hash"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "db_query"
     ],
     "examples": [
      "captured stdout of `holo clients issue tablet-reader --scopes archive:read --local`",
      "rows of `SELECT name, key_hash, key_hint FROM client_keys` read through `wrangler d1 execute --local --json`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves an issued client's secret reaches the operator once, on stdout, after D1 confirms the write, while D1 and every later command hold only its hash and a masked hint",
     "examples": [
      "a self-parsing `clients` group in commands/clients.ts that holo.ts hands `clients \u2026` to before its global parser runs",
      "one `INSERT \u2026 ON CONFLICT(name) DO UPDATE \u2026 WHERE revoked_at IS NOT NULL RETURNING name` run through the wrangler child process",
      "a `list` that prints the `door:` line and each row's NAME and KEY hint"
     ]
    },
    "cases": [
     {
      "start_ref": "fresh_local_archive",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `holo clients issue tablet-reader --scopes archive:read --local` from a directory outside the repository",
        "run `holo clients list --local`",
        "read the `tablet-reader` row with `wrangler d1 execute --local --json --command \"SELECT name, key_hash, key_hint FROM client_keys\"`"
       ]
      },
      "end_state": {
       "must_observe": [
        "issue exits 0 and stdout holds exactly 1 line starting `secret: holo_`",
        "stdout holds the lines `client: tablet-reader` and `scopes: archive:read` and 1 line starting `door: ` that ends `/mcp`, each starting at column 1",
        "`list` prints 1 client row naming `tablet-reader` with the hint `holo_\u2026` followed by the last 4 characters of the issued secret",
        "the row's `key_hash` == the 64-character SHA-256 hex of the issued secret"
       ],
       "must_not_observe": [
        "the issued secret anywhere in the `list` output or in any `client_keys` column",
        "an empty table: 0 client rows after the issue",
        "`unknown command: $args.command` or `unknown flag: --scopes`"
       ]
      }
     },
     {
      "start_ref": "fresh_local_archive",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `holo clients issue tablet-reader --scopes archive:read --local` and keep the stored `key_hash`",
        "run the same command a second time while the client is active",
        "run `holo clients list --local` and read `key_hash` again"
       ]
      },
      "end_state": {
       "must_observe": [
        "the second issue exits with a code of 1 or higher and names `tablet-reader` as already issued",
        "`list` still prints exactly 1 row for `tablet-reader`",
        "`key_hash` after the second run == `key_hash` after the first run"
       ],
       "must_not_observe": [
        "a `secret:` line from the second run",
        "no row at all for `tablet-reader`, or 2 rows with that name"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the deployed preview archive, readable under the operator's Cloudflare credential, and two client secrets issued on a local archive WHEN `holo clients issue mgmt-probe-<run> --scopes archive:read --env preview` runs with no credential, then with CLOUDFLARE_API_TOKEN set to `not-a-token`, to the read-only client secret and to the Fulcrum client secret THEN each of the 4 runs exits with a code of 1 or higher, stderr contains `Cloudflare authorization` and stdout holds no `secret:` line; the authorized `holo clients list --env preview` exits 0 and reads line for line the same before and after, with no `mgmt-probe-<run>` row",
   "maps_to_ac": null,
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/preview-unauthorized-management.test.ts",
   "test_function": "DOOR-007-unauthorized-management",
   "verify": "HOLO_CLI_TARGET=preview pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/preview-unauthorized-management.test.ts -t DOOR-007-unauthorized-management",
   "test_tier": "integration",
   "verification_service": "the real `holo` binary, the real wrangler 4.127.1 binary, the Cloudflare API, and the preview D1 database `holocron-archive-preview`",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real `holo` binary, the real wrangler 4.127.1 binary, the Cloudflare API, and the preview D1 database `holocron-archive-preview`",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the credential check is removed and the command reports success from a stub when wrangler is refused",
      "the child process stdio is not piped, so wrangler opens its login prompt instead of failing closed",
      "a client secret is accepted as management authority and the row is persisted"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "api_response"
     ],
     "examples": [
      "captured stderr of each refused `holo clients issue \u2026 --env preview`",
      "the two authorized `holo clients list --env preview` outputs, before and after"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves only a Cloudflare account credential can change a client row, and that every other caller is refused in words that name Cloudflare authorization",
     "examples": [
      "wrangler spawned from an argv array with piped stdio and its non-zero exit mapped to one line naming Cloudflare authorization",
      "the secret generated but printed only after D1 confirms the write"
     ]
    },
    "cases": [
     {
      "start_ref": "preview_archive_authorized",
      "action": {
       "actor": "cli_user",
       "steps": [
        "record `holo clients list --env preview` under the operator's Cloudflare credential",
        "run `holo clients issue mgmt-probe-<run> --scopes archive:read --env preview` with HOME and XDG_CONFIG_HOME pointed at an empty directory and CLOUDFLARE_API_TOKEN unset",
        "record `holo clients list --env preview` under the operator's Cloudflare credential again"
       ]
      },
      "end_state": {
       "must_observe": [
        "the authorized `list` exits 0 and prints 1 line starting `door: ` that ends `/mcp`",
        "the unauthorized issue exits with a code of 1 or higher and stderr contains `Cloudflare authorization`",
        "the second authorized `list` output == the first, line for line"
       ],
       "must_not_observe": [
        "a `secret:` line on stdout",
        "no refusal: exit code 0 from the unauthorized issue",
        "a row named `mgmt-probe-<run>` in the second authorized `list`"
       ]
      }
     },
     {
      "start_ref": "local_client_secrets",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `holo clients issue mgmt-probe-<run> --scopes archive:read --env preview` three times, with CLOUDFLARE_API_TOKEN set in turn to `not-a-token`, to the read-only client secret, and to the Fulcrum client secret",
        "record `holo clients list --env preview` under the operator's Cloudflare credential"
       ]
      },
      "end_state": {
       "must_observe": [
        "all 3 runs exit with a code of 1 or higher and each stderr contains `Cloudflare authorization`",
        "the authorized `list` exits 0 and its rows == the rows recorded before the 3 runs"
       ],
       "must_not_observe": [
        "a `secret:` line from any of the 3 runs",
        "no refusal: exit code 0 from any of the 3 runs",
        "a row named `mgmt-probe-<run>`"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "stdout contains exactly 1 line starting `secret: holo_` when a new name is issued.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts -t FLOW-CLIENT01-issue-secret-once"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The stored `key_hash` equals the SHA-256 hex of the printed secret when a new name is issued.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts -t FLOW-CLIENT01-issue-secret-once"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The stored `key_hash` is unchanged when an active name is issued a second time.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts -t FLOW-CLIENT01-issue-secret-once"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The authorized preview `list` output is unchanged when four unauthorized issues have run.",
   "maps_to_ac": "AC-2",
   "verify": "HOLO_CLI_TARGET=preview pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/preview-unauthorized-management.test.ts -t DOOR-007-unauthorized-management"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/platform/src/cli/commands/clients.ts",
   "packages/platform/src/cli/holo.ts",
   "packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts",
   "packages/archive/tests/sprint-01/preview-unauthorized-management.test.ts"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "DOOR-007",
  "commit_sha": "5f7441646c0974052454b944b21851f4a3f3f404",
  "done": "DOOR-007 lands `holo clients issue` and the first `holo clients list`. holo.ts now hands `clients …` to a new self-parsing module (packages/platform/src/cli/commands/clients.ts) before parseArgs runs, so `--scopes`, `--env` and `--local` never reach the global parser, and its default branch now prints `${args.command}` instead of the literal `$args.command`. `issue` generates a `holo_` secret (32 random bytes, base64url), validates the name against a fixed pattern and the scopes against the closed set, writes the row itself through `wrangler d1 execute` spawned from an argv array with piped stdio and cwd at packages/archive (reading packages/archive/wrangler.jsonc as data with Bun.JSONC.parse), and prints `client:`, `scopes:`, `door:` and `secret:` at column one — the secret only after D1's `RETURNING name` confirms the write. D1 holds only the SHA-256 hex in key_hash and `holo_…` plus the last four characters in key_hint. An ACTIVE name is refused by the rowless RETURNING of the single INSERT … ON CONFLICT(name) DO UPDATE … WHERE revoked_at IS NOT NULL statement, because wrangler's local --json carries only meta.duration (measured). `list` prints the `door:` line and the NAME/KEY columns read from D1. Any caller without a Cloudflare account credential — no token and no stored login, a bogus token, or either door client secret offered as a token — exits non-zero with exactly one stderr line containing `Cloudflare authorization`, and the authorized preview list is unchanged line for line. AC-1 is proven on the real bin/holo plus real wrangler 4.127.1 over a run-scoped local D1 migrated by 0001_door_v1.sql, and the locked flow FLOW-CLIENT01-issue-secret-once now PASSes run_flow.py with a watched RED proof, surface/coldboot lints and a fresh artifact; AC-2 is proven against the real Cloudflare API and the preview database holocron-archive-preview.",
  "deviations": [],
  "concerns": [
    "This worktree had no packages/platform/node_modules, which made the pre-commit `platform-typecheck` job report six errors in src/inference/{budget-ledger,telemetry}.ts. I proved them pre-existing (git stash of holo.ts plus moving clients.ts aside reproduced the identical six) and then symlinked the primary checkout's packages/platform/node_modules — the same fallback bin/holo already performs — so the gate runs against the real dependency tree. No source outside WRITE-ALLOWED was changed; the symlink is untracked.",
    "run_flow.py requires a watched failing run of the locked command, so the RED proof at .tmp/sprint-01-.../e2e-evidence/FLOW-CLIENT01-issue-secret-once.red.log was captured by reverting the working tree to the pre-implementation source after the commit. Its header records `head=5f744...` with a `+dirty` marker, so the revert is visible rather than disguised; the independent pre-implementation run is also kept under evidence/implementer-cycle-1/red/ac1-cli-issue-secret-once.log (timestamped before any source change).",
    "The preview `client_keys` table holds 0 rows after the AC-2 run, so no probe row and no issued preview key survive; issuing keys against preview is DOOR-005/gate work, not this task's."
  ],
  "findings": [
    "wrangler 4.127.1 local `d1 execute --json` returns `meta: {duration}` only (no `changes`), confirming the task's note — the active-name check must read RETURNING's empty array, which it does.",
    "wrangler's missing-credential failure arrives as a JSON `error.text` on stdout (not stderr) with exit 1, and an invalid token as `Authentication error [code: 10000]`; the classifier matches both, and with piped stdio no login prompt is offered."
  ],
  "scope_impact": [
    {
      "target": "packages/platform/src/cli/commands/clients.ts",
      "found": "No clients command module existed; holo.ts parsed every flag before dispatch, so `clients …` and its three flags were unreachable.",
      "change": "New self-parsing group with `issue` and `list`: secret generation, SHA-256 hash and masked hint, closed-set scope validation, name validation, wrangler spawned from an argv array with piped stdio at packages/archive, door URL resolved from wrangler.jsonc (vars.DOOR_URL / env.<name>.vars.DOOR_URL / http://127.0.0.1:<dev.port>/mcp), and one fail-closed line naming Cloudflare authorization for every refused credential."
    },
    {
      "target": "packages/platform/src/cli/holo.ts",
      "found": "main() ran parseArgs first (so `--scopes`/`--env`/`--local` exited 2 as unknown flags) and the default branch printed the literal `$args.command`.",
      "change": "Hands `clients …` to commands/clients.ts before parseArgs, fixes the default branch to `${args.command}`, and lists the two new commands in printHelp."
    },
    {
      "target": "packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts",
      "found": "The flow had no test; nothing ran the real CLI against a migrated local D1 or read the row back.",
      "change": "AC-1 e2e test: issues from outside the repository, asserts exactly one `secret: holo_` line, the four column-one lines and a `/mcp` door line, reads the row back through wrangler --json (hash == SHA-256 of the secret, hint == holo_…+last4, secret in no column), and refuses a second issue of the active name with the hash unchanged; writes the flow's artifact from what it observed, redacting the secret and refusing to write on a leak."
    },
    {
      "target": "packages/archive/tests/sprint-01/preview-unauthorized-management.test.ts",
      "found": "Nothing proved that only a Cloudflare account credential can change a client row, or that a door secret is not management authority.",
      "change": "AC-2 integration test: four unauthorized issues against `--env preview` (no credential with HOME/XDG_CONFIG_HOME emptied, a bogus token, and the two real client secrets issued locally) each exit >= 1 with `Cloudflare authorization` on stderr and no `secret:` line, while the authorized `list` is identical before and after and holds no probe row."
    }
  ],
  "feedback": []
}
```
