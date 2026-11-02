# DOOR-020 — Import the existing keys as named clients with `holo clients import-legacy`

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Sequence: 1 · Wave: H
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: 7da7ce2641a46c6acb4fef4e993737a1968f66e6
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## BACKGROUND

**Problem.** The cloud door admits a key only when `client_keys` holds its SHA-256 hash. The keys in use today were never issued by `holo clients issue`: they are env-var values on the device host. Without an import, the agents' shared key stops working the moment traffic moves to the cloud door.

**Why it matters.** The PRD keeps the old shared key valid through migration as the named client `agents (shared key)` (04-api-design.md lines 29-34). Gate step 34 opens the production door with that key, and gate step 36 lists `web`, `operator-cli` and `agents (shared key)`.

**Current.** At HEAD 4f6ff66ec the device matches four env-var keys by string equality (`packages/platform/src/http/middleware/scoped-key.ts` lines 37-44). `commands/clients.ts` does not exist until DOOR-007. After DOOR-008 the `clients` group has `issue`, `list` and `revoke`, and each of them mints or reads a row; none can store a hash it is given.

**Desired.** `holo clients import-legacy --hash '<name>=<sha256 hex>' --scopes <list>` writes one `client_keys` row per pair with `key_hint` `imported`. It never sees a secret. The door then resolves the old key to its named client exactly as it resolves an issued one. The three live keys are imported into production once.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Validate every `--hash` pair before the first write: split it at the LAST `=`, trim both parts, lower-case the hash, and require exactly 64 hex characters. One bad pair exits non-zero with a message naming `64` hex characters and writes no row.
- MUST: Write each row with `key_hint` set to the literal `imported` and the scopes from `--scopes` (`none` stores an empty set), using `INSERT … ON CONFLICT(name) DO NOTHING RETURNING name`: one returned row prints `imported <name>`, no returned row prints `exists <name>` and changes nothing. Both cases exit `0`.
- MUST: Reuse the `clients` group's own target flags (`--local`, `--env preview`, production with no flag), scope validator, row builder and SQL-literal quoting from DOOR-007. A name that holds spaces, parentheses or `'` reaches D1 intact.
- MUST: Run the production import for `agents (shared key)`, `web` and `operator-cli` and confirm it with `holo clients list` before reporting done. If the device host or the Cloudflare credential is out of reach, report BLOCKED with the command that failed.
- NEVER: Accept, read, print or log a secret: the command takes hashes only and prints no `secret:` line, and no key value is typed into a file in the repository, a commit, a task log or this task file.
- NEVER: Edit `packages/platform/src/cli/holo.ts`, any file under `packages/archive/src/`, or the door's key lookup. A door-side failure of this proof goes back to DOOR-005 as a fix task.
- NEVER: Create a row for the retired mobile key (`HOLO_KEY_RN`), or make a client row in the test by SQL.
- STRICTLY: The proof boots the real door with `startDoor()`, runs the real `bin/holo` through `holo()` with `persistTo` set to that door's state directory, and calls the door with `rawPost()` and `connectClient()`. No mock, no stub, no skipped case.
- STRICTLY: The test file keeps the name `clients-import-legacy.test.ts`: it runs on `packages/archive/vitest.config.ts` (the door lane) and the `test:door` script selects it by that name. A `cli-` prefix would move it to the CLI lane, which boots no door.

## SPECIFICATION

**Objective:** Add `holo clients import-legacy` so that a key which already exists becomes a named client from its SHA-256 hash alone, and import the three live keys into the production archive.

**Success state:** `pnpm -C packages/archive exec vitest run tests/sprint-01/clients-import-legacy.test.ts -t DOOR-020-IMPORTED-KEY-OPENS-DOOR` exits 0. On a fresh local archive, `holo clients import-legacy --hash 'legacy agents (shared key)=<hex>' --scopes archive:read --local` exits `0` and prints `imported legacy agents (shared key)`; `holo clients list --local` shows that row with MAY `read`, LAST USED `never` and KEY `imported`; the secret behind the hash completes an MCP `initialize` with HTTP `200` while `holo_not-imported` gets `401` `KEY_UNKNOWN`; a second list shows a UTC time under LAST USED. A 6-character hash exits non-zero naming `64` hex characters and the list still holds exactly `1` row. `--scopes none` lists MAY `none` and that key still gets HTTP `200`. Against production, `holo clients list` shows `web`, `operator-cli` and `agents (shared key)` with KEY `imported`, and no secret was printed (gate steps 5, 6, 12, 34 and 36).

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **empty_archive** (migration_fixture): A fresh archive from `startDoor()`: a new run-scoped state directory with migration 0001 applied and the door running on it. The CLI runs through `holo()` from `tests/harness/holo-cli.ts` with `persistTo` set to that directory. `holo clients list --local` prints the header and 0 client rows.
  - `client_keys`: 0 rows
  - the door answers at `http://127.0.0.1:<dev.port>/mcp`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A key that existed before the import opens the door as its named client, from its hash alone

**GIVEN** a fresh archive from `startDoor()` with 0 `client_keys` rows, and a secret made in the test that the CLI is given only as its SHA-256 hex  
**WHEN** `holo clients import-legacy --hash '<name>=<hex>' --scopes <list> --local` runs for `legacy agents (shared key)` with `archive:read`, again for that name with a different hash, for `short=abc123`, and on a fresh archive for `legacy operator` with `none`, and each secret is then presented at the door  
**THEN** the first import exits `0` and prints `imported legacy agents (shared key)` with no `secret:` line; `holo clients list --local` shows that row with MAY `read`, LAST USED `never` and KEY `imported`; the pre-existing secret completes `initialize` with HTTP `200` while the made-up bearer `holo_not-imported` answers `401` with `code` `KEY_UNKNOWN`; a second list shows a UTC time under LAST USED; the repeated name prints `exists legacy agents (shared key)` and the first secret still answers `200`; `short=abc123` exits non-zero with a message naming `64` hex characters and the list holds exactly `1` row; `legacy operator` lists MAY `none` and KEY `imported`, and its secret answers `200`

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/clients-import-legacy.test.ts` |
| Test function | `DOOR-020-IMPORTED-KEY-OPENS-DOOR` |
| Tier | `integration` |
| Verification service | real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/clients-import-legacy.test.ts -t DOOR-020-IMPORTED-KEY-OPENS-DOOR` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI
- **negative control** — would fail if:
  - `import-legacy` prints `imported` but writes no row (no-op)
  - the CLI stores a digest the door does not compute (wrong constant or a salted hash), so the secret is `KEY_UNKNOWN`
  - the row is written under a hardcoded name instead of the name in the pair
  - the door admits any bearer, so the import is not what opened it
- **evidence**: stdout, api_response (capture required: True)
  - example: the `import-legacy` output
  - example: the `holo clients list --local` table
  - example: the door's answers to the old secret and to a made-up one
- **build proof** — anything that proves a secret that existed before the import, known to the CLI only as its SHA-256 hash, opens the door as the named client, and that the command never sees or prints a secret
  - example: one `client_keys` row per `name=hash` pair, split at the last `=`, with `key_hint` `imported`
- **case 1** — start `empty_archive` · actor: cli_user
  - step: make a secret in the test, `holo_legacy_<run>`, and compute its SHA-256 hex
  - step: run `holo clients import-legacy --hash 'legacy agents (shared key)=<that hex>' --scopes archive:read --local`
  - step: run `holo clients list --local`
  - step: complete an MCP `initialize` at the door with the secret as bearer
  - step: POST a JSON-RPC `tools/list` with the made-up bearer `holo_not-imported`
  - step: run `holo clients list --local` again
  - must_observe: the import exits `0` and prints `imported legacy agents (shared key)`
  - must_observe: the first list shows the row `legacy agents (shared key)` with MAY `read`, LAST USED `never` and KEY `imported`
  - must_observe: the `initialize` with the pre-existing secret answers HTTP `200`
  - must_observe: the made-up bearer answers `401` with `code` `KEY_UNKNOWN`
  - must_observe: the second list shows a UTC time under LAST USED on the `legacy agents (shared key)` row
  - must_not_observe: `KEY_UNKNOWN` for the imported secret
  - must_not_observe: a `secret:` line or the secret text in any CLI output
  - must_not_observe: an empty client list
- **case 2** — start `empty_archive` · actor: cli_user
  - step: import `legacy agents (shared key)` with the secret's hash as in the first case
  - step: run the same `import-legacy` again for that name with a different 64-hex hash
  - step: run `holo clients import-legacy --hash 'short=abc123' --scopes archive:read --local`
  - step: replay the first secret at the door
  - step: run `holo clients list --local`
  - must_observe: the repeated name is reported as existing and left unchanged: the first secret still answers HTTP `200`
  - must_observe: the 6-character hash is refused with a non-zero exit code and a message naming `64` hex characters
  - must_observe: the list has exactly `1` row
  - must_not_observe: a `short` row in the list
  - must_not_observe: the first secret refused after the second import
  - must_not_observe: an empty error message
- **case 3** — start `empty_archive` · actor: cli_user
  - step: make a second secret in the test and compute its SHA-256 hex
  - step: run `holo clients import-legacy --hash 'legacy operator=<that hex>' --scopes none --local`
  - step: run `holo clients list --local`
  - step: complete an MCP `initialize` at the door with that secret as bearer
  - must_observe: the import exits `0` and prints `imported legacy operator`
  - must_observe: the list shows the `legacy operator` row with MAY `none` and KEY `imported`
  - must_observe: the `initialize` answers HTTP `200`: a client with no scopes still authenticates
  - must_not_observe: `KEY_UNKNOWN` for the no-scope secret
  - must_not_observe: a scope word other than `none` under MAY on that row
  - must_not_observe: an empty client list

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The `import-legacy` output contains `imported legacy agents (shared key)` when the command is given one `name=hash` pair whose hash has 64 hex characters. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/clients-import-legacy.test.ts -t DOOR-020-IMPORTED-KEY-OPENS-DOOR` |
| TC-2 | The door answers HTTP 200 to `initialize` when the bearer is the secret whose SHA-256 hash was imported. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/clients-import-legacy.test.ts -t DOOR-020-IMPORTED-KEY-OPENS-DOOR` |
| TC-3 | The LAST USED cell of the imported row holds a UTC time when the imported secret has made one admitted call. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/clients-import-legacy.test.ts -t DOOR-020-IMPORTED-KEY-OPENS-DOOR` |
| TC-4 | The door answers HTTP 401 with code `KEY_UNKNOWN` when the bearer is `holo_not-imported`. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/clients-import-legacy.test.ts -t DOOR-020-IMPORTED-KEY-OPENS-DOOR` |
| TC-5 | The count of `secret:` lines in the CLI output equals 0 when `import-legacy` runs. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/clients-import-legacy.test.ts -t DOOR-020-IMPORTED-KEY-OPENS-DOOR` |
| TC-6 | The `import-legacy` error message contains `64` when the hash in the pair has 6 characters. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/clients-import-legacy.test.ts -t DOOR-020-IMPORTED-KEY-OPENS-DOOR` |
| TC-7 | The client list holds exactly 1 row when a repeated name and a 6-character hash follow the first import. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/clients-import-legacy.test.ts -t DOOR-020-IMPORTED-KEY-OPENS-DOOR` |
| TC-8 | The MAY cell of the `legacy operator` row reads `none` when the row is imported with `--scopes none`. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/clients-import-legacy.test.ts -t DOOR-020-IMPORTED-KEY-OPENS-DOOR` |

## READING LIST (canonical pattern first)

- packages/platform/src/cli/holo.ts :762-772 — exitUnknownFlag: the global parser exits 2 on a flag it does not list, which is why the clients group parses its own arguments
- packages/platform/src/cli/holo.ts :9270-9287 — the default branch that prints `unknown command` today; packages/platform/src/cli/commands/clients.ts does not exist until DOOR-007
- bin/holo :1-10 — the wrapper the test runs as a subprocess: bun plus packages/platform/src/cli/holo.ts
- packages/platform/src/http/middleware/scoped-key.ts :37-44 — the four env-var keys in use today; three of them become the named clients web, operator-cli and agents (shared key)
- AGENTS.md :28-80 — the value-free secret index: where the live key names are stored, never their values
- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md :29-34 — named clients: the old shared key stays valid through migration as `agents (shared key)`

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/cli/commands/clients.ts (MODIFY)
- packages/archive/tests/sprint-01/clients-import-legacy.test.ts (NEW)

**Write scope** (what each allowed write may change)

- packages/platform/src/cli/commands/clients.ts: one new `import-legacy` branch in the `clients` group and its line in the group's usage text; `issue`, `list` and `revoke` stay byte-unchanged
- packages/archive/tests/sprint-01/clients-import-legacy.test.ts: the one door-lane proof, `DOOR-020-IMPORTED-KEY-OPENS-DOOR`

**WRITE-PROHIBITED**

- packages/platform/src/cli/holo.ts - the clients group parses its own arguments, so the global parser is not edited
- packages/archive/src/** - the door is DOOR-004, DOOR-005 and the tool tasks; a door-side failure goes back to DOOR-005
- packages/archive/tests/harness/** - DOOR-016 and CLI-102 own the harness
- packages/platform/config/** - no secret store or config change
- packages/web/** - no cockpit change
- .spec/e2e-policy/** - governed policy files

## CAPABILITY CHAIN

- **touches**: CAP-KEY-01
- **provide**: `holo clients import-legacy --hash <name>=<sha256> --scopes <list>`
- **provide**: production client rows `web`, `operator-cli` and `agents (shared key)`
- **consume**: the self-parsing `clients` command group, its D1 access and its hash rule (DOOR-007, DOOR-008)
- **consume**: client_keys table with key_hint (DOOR-003)
- **consume**: the door's per-call key lookup by SHA-256 digest (DOOR-005)
- **consume**: `startDoor()`, `connectClient()` and `rawPost()` (DOOR-016) and `holo()` (CLI-102)
- **boundary_contract**: no secret value reaches the laptop, a log or the terminal: the command takes hashes only
- **boundary_contract**: an imported key resolves to its named client exactly as an issued one does
- **boundary_contract**: the retired mobile key gets no row; its named refusal is a later sprint

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md (Client identity and key lifecycle)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md (client_keys)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/08-technical-risks.md (risk 10)
- .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/SPRINT.md (gate steps 5, 6, 12, 34, 36)
- .tmp/kb-sprint-tasks-plan/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone-round/notes.md (mcp-planner rulings F4 f, F5, F7; mastra-planner measured facts)

**Interaction notes**

- TEST SHAPE: one `it()` whose title starts with `DOOR-020-IMPORTED-KEY-OPENS-DOOR`, with its own timeout of 240 seconds, because it boots three doors. Each of the three cases calls `startDoor()` for its own fresh archive and calls `stop()` in a `finally` block.
- SECRET IN THE TEST: make `holo_legacy_<run>` from `crypto.randomUUID()` and hash it with `createHash('sha256')` from `node:crypto`. After every CLI call, assert that stdout plus stderr holds neither the text `secret:` nor the secret itself. Log names, exit codes and HTTP statuses only.
- DOOR CALLS: read the HTTP status with `rawPost(url, key, body)`: an `initialize` body with the imported secret answers `200`, and a `tools/list` body with `holo_not-imported` answers `401` whose JSON body has `code` `KEY_UNKNOWN`. Also complete one `connectClient(url, secret)` handshake so the official SDK client is on the path.
- LIST PARSE: the name holds single spaces and parentheses, so find the row with `line.startsWith(name)` and split its remaining cells on two or more spaces.
- EXISTING NAME: mastra-planner measured on wrangler 4.127.1 that local `--json` output carries no change count and that `RETURNING name` returns no row when nothing was written. `ON CONFLICT(name) DO NOTHING RETURNING name` is therefore the test for an existing name. A revoked name also counts as existing: bringing it back is `issue`'s job.
- HASH CASE: store the hash in lower case. `shasum -a 256` prints lower case, and the door compares the lower-case hex it computes from the bearer.
- PRODUCTION IMPORT, after GREEN: (1) on the device host, read-only, hash the values of `HOLO_KEY_MCP`, `HOLO_KEY_WEB` and `HOLO_KEY_CONTROL` with `printf %s` piped to `shasum -a 256`, as gate step 5 does; AGENTS.md lines 28-80 name where those values are stored. Carry only the three 64-hex strings. (2) Run `holo clients import-legacy --hash 'agents (shared key)=<hex>' --hash 'web=<hex>' --scopes archive:read,archive:write,share:manage,research:request`, then `holo clients import-legacy --hash 'operator-cli=<hex>' --scopes none`, with no `--env` flag. (3) Run `holo clients list` and read the three rows.
- GATE: step 5 runs this command against preview, step 6 reads KEY `imported`, step 12 opens the preview door with the old secret, and steps 34 and 36 read the production rows.

**Pattern:**

```ts
// packages/platform/src/cli/commands/clients.ts: a fourth branch beside issue | list | revoke.
// The helper names below are illustrative. Use the ones DOOR-007 and DOOR-008 left in this file; add no second copy.
case 'import-legacy': {
  const scopes = parseScopes(flag('--scopes'));          // the issue validator; 'none' gives []
  const rows = flags('--hash').map((pair) => {           // --hash may repeat: one row per pair
    const cut = pair.lastIndexOf('=');                   // the LAST '=': a name may hold spaces and parentheses
    const name = pair.slice(0, cut).trim();
    const hash = pair.slice(cut + 1).trim().toLowerCase();
    if (cut < 1 || !/^[0-9a-f]{64}$/.test(hash)) {
      fail(`import-legacy: ${name || pair}: the hash must be 64 hex characters (the SHA-256 of the key)`);
    }
    return { name, hash };
  });                                                    // every pair is checked before the first write
  if (rows.length === 0) fail('import-legacy: give at least one --hash <name>=<sha256 hex>');
  for (const { name, hash } of rows) {
    const made = await d1(target, `${insertClientSql({ name, hash, scopes, keyHint: 'imported' })} ON CONFLICT(name) DO NOTHING RETURNING name`);
    console.log(made.length === 1 ? `imported ${name}` : `exists ${name}`);
  }
  return 0;
}
```

**Pattern source:** `packages/platform/src/cli/holo.ts:762-772 (why the group parses its own flags); the `issue` branch of packages/platform/src/cli/commands/clients.ts as DOOR-007 and DOOR-008 leave it`

**Anti-pattern:** A `--key` or `--secret` flag, or reading a key from an env var and hashing it in the CLI; a salted or truncated hash; splitting the pair at the first `=`; writing rows before every pair is checked; an upsert that replaces the hash of an existing name; a raw name concatenated into SQL; a client row inserted by SQL in the test; a mocked door or a mocked `holo`; a second D1 helper or scope parser beside DOOR-007's; an edit to `holo.ts`.

## AGENT INSTRUCTIONS (TDD Flow)

Read `commands/clients.ts` as DOOR-008 left it, then `tests/harness/door-harness.ts` and `tests/harness/holo-cli.ts`. Write the test FIRST and run the verify command against the unchanged CLI: it must fail at the first step, because `import-legacy` is not a subcommand. Save that RED output under `.tmp/DOOR-020/cycle-1/red/`. Then add the one branch and turn the test GREEN; save the output under `.tmp/DOOR-020/cycle-1/green/`. Never write the branch before its RED is on disk. After GREEN, run the production import in the order the interaction notes give, and paste the `holo clients list` table (it holds no secret) into the evidence directory. If the device host or the Cloudflare credential is out of reach, stop and report BLOCKED with the failing command: the local proof alone does not close this task.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (test written, `clients.ts` unchanged) | `pnpm -C packages/archive exec vitest run tests/sprint-01/clients-import-legacy.test.ts -t DOOR-020-IMPORTED-KEY-OPENS-DOOR` | fails at the first step: `import-legacy` is not a `clients` subcommand yet, so the CLI exits non-zero and no row is written; output saved under `.tmp/DOOR-020/cycle-1/red/` |
| GREEN (task-local proof) | `pnpm -C packages/archive exec vitest run tests/sprint-01/clients-import-legacy.test.ts -t DOOR-020-IMPORTED-KEY-OPENS-DOOR` | exit 0 and `1 passed`; output saved under `.tmp/DOOR-020/cycle-1/green/` |
| door lane | `pnpm -C packages/archive run test:door` | exit 0: every door contract file present at this wave still passes, this one included |
| CLI lane | `pnpm test:cli` | exit 0: the issue, list and revoke flows are unchanged by the edit to `clients.ts` |
| global parser untouched | `grep -c 'import-legacy' packages/platform/src/cli/holo.ts` | prints `0` |
| production import (operator credential) | `holo clients list` | rows `web` and `agents (shared key)` with MAY `read, write, share, request research`, row `operator-cli` with MAY `none`, all three with KEY `imported`, and no `secret:` text in the output |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/cli/commands/clients.ts packages/archive/tests/sprint-01/clients-import-legacy.test.ts` | exit 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED (plus the `.tmp/DOOR-020/**` logs flagged in NOTES) |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: The fusion kept this with mcp-implementer: the lens that owns the CLI assigned it here, and the hash it writes must equal the digest the door computes (CAP-KEY-01).

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/DOOR-020/cycle-N/`
- the GREEN log holds the `import-legacy` output, both `holo clients list --local` tables and the door's HTTP statuses, and holds no secret
- the production `holo clients list` table with the three imported rows
- every verification gate above run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- AC-1 proven against the real door on `wrangler dev` and the real `bin/holo`, with each negative control failing the stated way
- The `verify` command selects this task's own test file and exactly one test
- No secret is accepted, printed, logged or committed; the command takes hashes only
- A bad pair writes nothing, and an existing name is left unchanged
- security-reviewer has reviewed the import of real key hashes, and mastra-reviewer has reviewed the edit to `clients.ts`
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: DOOR-008, DOOR-005, DOOR-016
- Blocks: DOOR-018

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/mcp-rules/README.md
- ~/Projects/brain/docs/mcp-rules/security.md
- ~/Projects/brain/docs/mcp-rules/testing.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md

## NOTES

BLOCKER TO NAME: the production import needs read access to the device host, to compute three hashes, and a Cloudflare credential that can write the production D1. The local proof needs neither. The task is not done until `holo clients list` shows `web`, `operator-cli` and `agents (shared key)`; gate steps 34 and 36 verify that. || REVIEW: mcp-reviewer owns the review. The committed plan also asks security-reviewer to review this task, because it carries real key hashes from the device host to production, and mastra-reviewer to review the edit to `clients.ts`, the file its suite owns. || LANE (ruling F4 f): the test boots the door, so it stays on the door config and in the `test:door` script; it is not a `cli-` file and the CLI lane does not collect it. || WRITER ORDER (ruling F7): `clients.ts` has one writer per wave: DOOR-007, CLI-101, DOOR-008, then this task. || WORD `none` (fusion correction): `issue` refuses an empty scope set, so `import-legacy --scopes none` is the only real entrypoint that stores one. CLI-101 builds the MAY word `none`; this task's third case is its first proof. || LITERAL ADDED IN EXPANSION: the record says a repeated name is reported as existing and left unchanged. This file pins the line as `exists <name>` with exit `0`, so a second run of the production import is safe. || KEY PREFIX: the three live keys were not made by `holo clients issue` and need not start with `holo_`. The door must look a bearer up by its digest alone. If the proof or gate step 34 fails on a prefix filter, the fix is in DOOR-005's `auth.ts`, outside this task's write paths. || RETIRED KEY: `HOLO_KEY_RN` gets no row; its named refusal is a later sprint. || WRITE-ALLOWED FLAG: the RED and GREEN logs under `.tmp/DOOR-020/**` are not in `write_allowed`; they are flagged for the orchestrator.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DOOR-020",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "empty_archive": {
   "description": "A fresh archive from `startDoor()`: a new run-scoped state directory with migration 0001 applied and the door running on it. The CLI runs through `holo()` from `tests/harness/holo-cli.ts` with `persistTo` set to that directory. `holo clients list --local` prints the header and 0 client rows.",
   "seed_method": "migration_fixture",
   "records": [
    "`client_keys`: 0 rows",
    "the door answers at `http://127.0.0.1:<dev.port>/mcp`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN a fresh archive from `startDoor()` with 0 `client_keys` rows, and a secret made in the test that the CLI is given only as its SHA-256 hex WHEN `holo clients import-legacy --hash '<name>=<hex>' --scopes <list> --local` runs for `legacy agents (shared key)` with `archive:read`, again for that name with a different hash, for `short=abc123`, and on a fresh archive for `legacy operator` with `none`, and each secret is then presented at the door THEN the first import exits `0` and prints `imported legacy agents (shared key)` with no `secret:` line; `holo clients list --local` shows that row with MAY `read`, LAST USED `never` and KEY `imported`; the pre-existing secret completes `initialize` with HTTP `200` while the made-up bearer `holo_not-imported` answers `401` with `code` `KEY_UNKNOWN`; a second list shows a UTC time under LAST USED; the repeated name prints `exists legacy agents (shared key)` and the first secret still answers `200`; `short=abc123` exits non-zero with a message naming `64` hex characters and the list holds exactly `1` row; `legacy operator` lists MAY `none` and KEY `imported`, and its secret answers `200`",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/clients-import-legacy.test.ts",
   "test_function": "DOOR-020-IMPORTED-KEY-OPENS-DOOR",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/clients-import-legacy.test.ts -t DOOR-020-IMPORTED-KEY-OPENS-DOOR",
   "test_tier": "integration",
   "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "`import-legacy` prints `imported` but writes no row (no-op)",
      "the CLI stores a digest the door does not compute (wrong constant or a salted hash), so the secret is `KEY_UNKNOWN`",
      "the row is written under a hardcoded name instead of the name in the pair",
      "the door admits any bearer, so the import is not what opened it"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "api_response"
     ],
     "examples": [
      "the `import-legacy` output",
      "the `holo clients list --local` table",
      "the door's answers to the old secret and to a made-up one"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a secret that existed before the import, known to the CLI only as its SHA-256 hash, opens the door as the named client, and that the command never sees or prints a secret",
     "examples": [
      "one `client_keys` row per `name=hash` pair, split at the last `=`, with `key_hint` `imported`"
     ]
    },
    "cases": [
     {
      "start_ref": "empty_archive",
      "action": {
       "actor": "cli_user",
       "steps": [
        "make a secret in the test, `holo_legacy_<run>`, and compute its SHA-256 hex",
        "run `holo clients import-legacy --hash 'legacy agents (shared key)=<that hex>' --scopes archive:read --local`",
        "run `holo clients list --local`",
        "complete an MCP `initialize` at the door with the secret as bearer",
        "POST a JSON-RPC `tools/list` with the made-up bearer `holo_not-imported`",
        "run `holo clients list --local` again"
       ]
      },
      "end_state": {
       "must_observe": [
        "the import exits `0` and prints `imported legacy agents (shared key)`",
        "the first list shows the row `legacy agents (shared key)` with MAY `read`, LAST USED `never` and KEY `imported`",
        "the `initialize` with the pre-existing secret answers HTTP `200`",
        "the made-up bearer answers `401` with `code` `KEY_UNKNOWN`",
        "the second list shows a UTC time under LAST USED on the `legacy agents (shared key)` row"
       ],
       "must_not_observe": [
        "`KEY_UNKNOWN` for the imported secret",
        "a `secret:` line or the secret text in any CLI output",
        "an empty client list"
       ]
      }
     },
     {
      "start_ref": "empty_archive",
      "action": {
       "actor": "cli_user",
       "steps": [
        "import `legacy agents (shared key)` with the secret's hash as in the first case",
        "run the same `import-legacy` again for that name with a different 64-hex hash",
        "run `holo clients import-legacy --hash 'short=abc123' --scopes archive:read --local`",
        "replay the first secret at the door",
        "run `holo clients list --local`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the repeated name is reported as existing and left unchanged: the first secret still answers HTTP `200`",
        "the 6-character hash is refused with a non-zero exit code and a message naming `64` hex characters",
        "the list has exactly `1` row"
       ],
       "must_not_observe": [
        "a `short` row in the list",
        "the first secret refused after the second import",
        "an empty error message"
       ]
      }
     },
     {
      "start_ref": "empty_archive",
      "action": {
       "actor": "cli_user",
       "steps": [
        "make a second secret in the test and compute its SHA-256 hex",
        "run `holo clients import-legacy --hash 'legacy operator=<that hex>' --scopes none --local`",
        "run `holo clients list --local`",
        "complete an MCP `initialize` at the door with that secret as bearer"
       ]
      },
      "end_state": {
       "must_observe": [
        "the import exits `0` and prints `imported legacy operator`",
        "the list shows the `legacy operator` row with MAY `none` and KEY `imported`",
        "the `initialize` answers HTTP `200`: a client with no scopes still authenticates"
       ],
       "must_not_observe": [
        "`KEY_UNKNOWN` for the no-scope secret",
        "a scope word other than `none` under MAY on that row",
        "an empty client list"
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
   "description": "The `import-legacy` output contains `imported legacy agents (shared key)` when the command is given one `name=hash` pair whose hash has 64 hex characters.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/clients-import-legacy.test.ts -t DOOR-020-IMPORTED-KEY-OPENS-DOOR"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The door answers HTTP 200 to `initialize` when the bearer is the secret whose SHA-256 hash was imported.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/clients-import-legacy.test.ts -t DOOR-020-IMPORTED-KEY-OPENS-DOOR"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The LAST USED cell of the imported row holds a UTC time when the imported secret has made one admitted call.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/clients-import-legacy.test.ts -t DOOR-020-IMPORTED-KEY-OPENS-DOOR"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The door answers HTTP 401 with code `KEY_UNKNOWN` when the bearer is `holo_not-imported`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/clients-import-legacy.test.ts -t DOOR-020-IMPORTED-KEY-OPENS-DOOR"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The count of `secret:` lines in the CLI output equals 0 when `import-legacy` runs.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/clients-import-legacy.test.ts -t DOOR-020-IMPORTED-KEY-OPENS-DOOR"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "The `import-legacy` error message contains `64` when the hash in the pair has 6 characters.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/clients-import-legacy.test.ts -t DOOR-020-IMPORTED-KEY-OPENS-DOOR"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "The client list holds exactly 1 row when a repeated name and a 6-character hash follow the first import.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/clients-import-legacy.test.ts -t DOOR-020-IMPORTED-KEY-OPENS-DOOR"
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "The MAY cell of the `legacy operator` row reads `none` when the row is imported with `--scopes none`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/clients-import-legacy.test.ts -t DOOR-020-IMPORTED-KEY-OPENS-DOOR"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/platform/src/cli/commands/clients.ts",
   "packages/archive/tests/sprint-01/clients-import-legacy.test.ts"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "DOOR-020",
  "commit_sha": "7da7ce2641a46c6acb4fef4e993737a1968f66e6",
  "done": "DOOR-020 adds `holo clients import-legacy --hash '<name>=<sha256 hex>' [--hash …] --scopes <list|none> [--local|--env|production]` to `packages/platform/src/cli/commands/clients.ts`, so a key that existed before this CLI becomes the named client whose digest it is given, without the command ever receiving, printing or logging a secret. Every pair is validated before the first write (split at the LAST `=`, trimmed, digest lower-cased and required to be 64 hex characters), each row is written with `key_hint` `imported` through `INSERT … ON CONFLICT(name) DO NOTHING RETURNING name`, and both outcomes exit 0 (`imported <name>` / `exists <name>`), so a repeated run is safe and a replacement can never overwrite a live key. The row builder is now one shared function (`insertClientSql`) that `issue` also uses, so there is one row shape and one quoting rule. A new door-lane proof boots the real archive Worker on `wrangler dev` over a run-scoped local D1 and drives the real `bin/holo`: the pre-existing secret completes an MCP `initialize` with HTTP 200, `holo_not-imported` answers 401 `KEY_UNKNOWN`, the second `list` shows a UTC LAST USED, the repeated name is `exists` with the first secret still admitted, `short=abc123` is refused naming `64` hex characters with exactly one row left, and a `--scopes none` import lists MAY `none` and still authenticates. The three live keys were imported into production and confirmed with `holo clients list` (rows `agents (shared key)`, `web`, `operator-cli`, all KEY `imported`).",
  "deviations": [
    "The task's write scope says `issue`, `list` and `revoke` stay byte-unchanged, while its MUST requires reusing the group's row builder and quoting. No row builder existed as a function, so `insertClientSql` was extracted out of `issue`; `issue`'s behaviour is identical (the CLI lane — 6 files, 9 tests — is green at this commit) and there is still exactly one row shape and one quoting rule rather than a second copy.",
    "`parseGroup` had to learn the repeatable `--hash` flag because it rejects every flag it does not list; the global parser in `holo.ts` was not edited.",
    "An extra guard refuses a name containing a control character (a newline would corrupt the one-line `list` table); no specified behaviour changed.",
    "Evidence is stored in the orchestrator-named directory `.kb-run-sprint/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/DOOR-020/evidence/implementer-cycle-1/` and mirrored into `.tmp/DOOR-020/cycle-1/`, which the task's AGENT INSTRUCTIONS name."
  ],
  "concerns": [
    "The production Worker is not reachable at the configured `DOOR_URL` (`https://holocron-archive.justin-d51.workers.dev/mcp`): Cloudflare answers 404 Error 1042 `No Workers script was found`. The task's MUST (import the three rows and confirm with `holo clients list`) is satisfied, but gate step 34's live door check could not be run from here and belongs to the human gate or the deploy task.",
    "The `test:door` command the verification protocol lists exits 1 for a reason outside this task: `tests/harness/harness-boot.test.ts:149` still asserts the pre-DOOR-004/005 scaffold answer `501 {error:'door_not_built'}` while the door now answers `401`. Proven pre-existing by `git stash` at base f2879ebee; that harness file is DOOR-016's and write-prohibited here. Every door contract file that `test:door` selects apart from it passes, this task's proof included."
  ],
  "findings": [
    "`packages/archive/tests/harness/harness-boot.test.ts:149` (owned by DOOR-016, write-prohibited for this task) asserts the scaffold seam `501 {error:'door_not_built'}`; DOOR-005 makes POST /mcp answer `401`, so HARNESS-BOOT fails on a clean tree without this change. Proof saved at evidence/implementer-cycle-1/green/pre-existing-harness-boot-501-proof.txt.",
    "Production `client_keys` held 0 rows before this task; it now holds `agents (shared key)` and `web` with MAY `read, write, share, request research` and `operator-cli` with MAY `none`, all three KEY `imported`, LAST USED `never`.",
    "The production import needed no `CLOUDFLARE_API_TOKEN` in `.env`: wrangler's own stored authorization wrote to remote D1 and exited 0.",
    "The three live key values are stored at `services/platform/config/secrets.yaml` on the `holocron` host, not at the `packages/platform/config/secrets.yaml` path AGENTS.md names locally; only their SHA-256 digests were carried off the host."
  ],
  "scope_impact": [
    {
      "target": "packages/platform/src/cli/commands/clients.ts",
      "found": "The `clients` group had `issue`, `list` and `revoke`; no subcommand could store a hash it was given, and the row shape was built inline inside `issue`.",
      "change": "Added the `import-legacy` branch (validate every `<name>=<sha256>` pair before any write, `--scopes none` stores an empty set, `ON CONFLICT(name) DO NOTHING RETURNING name` prints `imported`/`exists` and exits 0), taught `parseGroup` the repeatable `--hash` flag, and extracted the shared `insertClientSql` row builder that `issue` and `import-legacy` both use. `holo.ts` is untouched (`grep -c import-legacy` prints 0)."
    },
    {
      "target": "packages/archive/tests/sprint-01/clients-import-legacy.test.ts",
      "found": "No door-lane proof existed for importing a pre-existing key from its digest.",
      "change": "Added `DOOR-020-IMPORTED-KEY-OPENS-DOOR` (integration, 240 s, three fresh archives each with its own `startDoor()` stopped in `finally`): import from digest only, `imported` output with no `secret:` line and no secret text, the pre-existing secret completing `initialize` with 200 and the SDK `connectClient` handshake, `holo_not-imported` → 401 `KEY_UNKNOWN`, LAST USED moving to UTC, the repeated name reported `exists` with the first secret still 200, a 6-character hash refused naming `64` hex characters with exactly one row left, and `--scopes none` listing MAY `none` while still authenticating."
    }
  ],
  "feedback": []
}
```
