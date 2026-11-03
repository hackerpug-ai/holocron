# FIX-CFW-007-1 — Widen CFW-007's write scope and boot the node-pool door live

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Wave: I (remediation)
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> Proposed By: cloudflare-workers-planner
> POINTS: 2 · TYPE: FIX · PRIORITY: P0
> Status: ✅ Completed

> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

## BACKGROUND

**Problem.** The CFW-007 candidate `bb6e3a27` returned NEEDS_FIXES on two blocking findings. Both belong to the task contract, not to the implementation's design.

- **F-CFW-007-1 — the contract is short by two files.** The candidate changes `packages/archive/src/door/endpoint.ts` and `packages/archive/vitest.workers.config.ts`, and both changes are load-bearing for AC-1: `endpoint.ts` reads the Worker's `DOOR_MODE` var and hands it to `createDoorServer(ctx, doorMode)`, which threads it into the one admission call; `vitest.workers.config.ts` adds the new test file to the workerd lane include and hands `wrangler.jsonc`'s text into workerd as a binding so TC-6 can read the config from inside the runtime. Neither path is in the frozen context's `allowed_files`, so no review can certify the diff even though the diff is right.
- **F-CFW-007-2 — the top-level `DOOR_MODE` var breaks DOOR-010.** `packages/archive/wrangler.jsonc` sets `vars.DOOR_MODE = "read-only"` at the top level. `startDoor()` in `packages/archive/tests/harness/door-harness.ts` boots `wrangler dev --port 8791 --persist-to <dir>` with no `--env`, so it reads those same top-level vars: every node-pool door boot is now read-only. `packages/archive/tests/sprint-01/door-documents.test.ts` fails 3/3 with `ARCHIVE_READ_ONLY` refusals, and passes 3/3 once only the `DOOR_MODE` var is removed. Sixteen node-pool files call `startDoor()`; the door's write proofs among them lose their writes at once.

**Why it matters.** CFW-007's own spec mandates the top-level var, so the var cannot simply be dropped: production must deploy locked under the documented command `npx wrangler deploy` (AGENTS.md § Deploy Policy → Archive Worker). The conflict is between a production declaration and the *local* boot every node-pool proof uses. The fix has to separate those two without weakening either.

**Current.** Top-level `vars` carries `DOOR_MODE: "read-only"`; `startDoor()` inherits it; every node-pool write is refused.

**Desired.** Top-level `vars` still carries `DOOR_MODE: "read-only"`, so production deploys locked and AC-1's TC-6 assertion stays true verbatim; `startDoor()` states, at its single argv site, that this boot is live, so the node-pool lane writes again. Two facts are proven separately and both stay proven: the config declares the lock (TC-6 at the workerd lane reads `wrangler.jsonc`), and the code enforces it (AC-1 passes `DOOR_MODE: 'read-only'` through the real handler).

## CRITICAL CONSTRAINTS (Never tier)

- MUST: keep `vars.DOOR_MODE: "read-only"` in the top level of `packages/archive/wrangler.jsonc`, so production stays locked under the documented `npx wrangler deploy` and CFW-007's TC-6 assertion and AC-1 text stay true without edit
- MUST: make the node-pool door boot explicitly live at the single `startDoor()` argv site by appending the two arguments `--var` and `DOOR_MODE:live` to the existing `['dev', '--port', String(port), '--persist-to', persistTo]` array in `packages/archive/tests/harness/door-harness.ts`
- MUST: document in that file's comment why the override exists, that any value other than `read-only` leaves the door live (matching `READ_ONLY_MODE` in `admission.ts`), and where the lock itself is proven (the workerd lane CFW-007 proof)
- MUST: widen CFW-007's WRITE-ALLOWED by exactly two paths — `packages/archive/src/door/endpoint.ts` and `packages/archive/vitest.workers.config.ts` — in the three places named under SPECIFICATION § Contract widening, and nowhere else in that file
- MUST: capture RED evidence by REMOVING the `--var DOOR_MODE:live` pair and re-running TC-1's command, showing 3 failing cases with `ARCHIVE_READ_ONLY`; the fix is only accepted with that capture
- NEVER: touch `packages/archive/wrangler.jsonc` — the production lock is already correct and any edit here is out of scope
- NEVER: weaken `admission.ts`, `endpoint.ts` or `cfw007-write-lock.e2e.test.ts` to make a suite pass; a green suite bought by removing the check is the failure this task exists to prevent
- NEVER: change `retry`, `testTimeout` or `fileParallelism` in either lane config to obtain a pass (repo-wide flake policy)
- NEVER: introduce a `.dev.vars` file or a `--env` switch as the fix; `.dev.vars` is uncommitted magic that CI does not have, and `--env preview` would move sixteen files onto preview bindings and stop the lane exercising the package's default config
- NEVER: move the lock into `env.production.vars` (see DESIGN § Rejected alternatives — it fails OPEN on the documented deploy command)
- STRICTLY: the two write_allowed paths only

## SPECIFICATION

**Objective:** Restore the node-pool door lane while leaving production's write lock exactly as the reviewer approved it, and bring CFW-007's write scope in line with what its own AC-1 needs.

**Success state:** `door-documents.test.ts` passes 3/3 on a plain node-pool boot; `door-share.test.ts` still returns a `shareUrl` built from `PUBLIC_DOCS_ORIGIN`, proving `--var` overrides one key and keeps the rest; the workerd CFW-007 proof still refuses every `readOnlyHint: false` row under `DOOR_MODE=read-only`; `wrangler.jsonc` is byte-identical to the candidate; CFW-007's contract lists five write-allowed paths and the effective allowance for the whole candidate range covers every changed file.

### Contract widening (F-CFW-007-1)

Edit `TASK-CFW-007.md` in exactly three places. Nothing else in that file may change — not AC-1, not the SCENARIO, not the TEST CRITERIA table.

1. **CRITICAL CONSTRAINTS**, the line `- STRICTLY: the three write_allowed paths only` becomes `- STRICTLY: the five write_allowed paths only`.
2. **GUARDRAILS → WRITE-ALLOWED**, after `- packages/archive/wrangler.jsonc (MODIFY)`, add:
   - `- packages/archive/src/door/endpoint.ts (MODIFY)`
   - `- packages/archive/vitest.workers.config.ts (MODIFY)`
3. **REQUIREMENT-CONTRACT v1 → `guardrails.write_allowed`**, append the same two paths to the JSON array, keeping the existing order.

Expected shape of the whole edit to that file: **+5 −2 lines across exactly 3 hunks.** The two deletions are the constraint line and the JSON array's comma (it must gain one when a fourth entry follows it). A larger diff is out of scope and fails review.

**Why these two and no others.** `endpoint.ts` is where the Worker var reaches the single decision: `handleDoor` reads `env.DOOR_MODE` and passes it to `createDoorServer`, whose handler calls `admit(ctx.client, row, doorMode)`. There is no other place to read a Worker var without adding a second gate, which AC-1's negative control forbids. `vitest.workers.config.ts` is the only way the AC-1 proof can (a) run at all and (b) assert on `wrangler.jsonc` from inside workerd, which has no filesystem.

### Effective write allowance for the CFW-007 candidate range

The reviewer's check "`git diff --name-only` is a subset of WRITE-ALLOWED" is evaluated over the range `d5ec8ab4d3ebe9ac63c7788f46c5823501062be2..<FIX-HEAD>`. Every path in that range, with its authorizing artifact:

| Path | Status | Authorized by |
|---|---|---|
| `packages/archive/src/door/admission.ts` | MODIFY | `TASK-CFW-007.md` (original) |
| `packages/archive/tests/sprint-01/cfw007-write-lock.e2e.test.ts` | NEW | `TASK-CFW-007.md` (original) |
| `packages/archive/wrangler.jsonc` | MODIFY | `TASK-CFW-007.md` (original) |
| `packages/archive/src/door/endpoint.ts` | MODIFY | `TASK-CFW-007.md` (widened by this task, hunks 2 and 3) |
| `packages/archive/vitest.workers.config.ts` | MODIFY | `TASK-CFW-007.md` (widened by this task, hunks 2 and 3) |
| `packages/archive/tests/harness/door-harness.ts` | MODIFY | this task (`FIX-CFW-007-1.md`) |
| `.spec/prds/.../TASK-CFW-007.md` | MODIFY | this task (`FIX-CFW-007-1.md`) — contract text only, 3 hunks |

No other product file may appear in that range.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **node_pool_local_archive** (live_boot_fixture): the node-pool door's own run-scoped local archive — `createLocalArchive()` migrates a temp local D1 through `wrangler d1 migrations apply --local --persist-to <dir>`, `holo clients issue --local` writes the client rows through the real operator CLI, and `startDoor()` boots the real `wrangler dev` on port 8791 against that same `--persist-to` directory
  - documents count 0 before any call
  - client `write-a` holds archive:read,archive:write
  - the dev boot carries `DOOR_MODE=live` through `--var`, and `DOOR_URL` / `PUBLIC_DOCS_ORIGIN` still arrive from `wrangler.jsonc`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The node-pool door boots live while production keeps its write lock

**GIVEN** the CFW-007 candidate `bb6e3a27` and `node_pool_local_archive`
**WHEN** the node-pool door lane boots the archive Worker with the fix in `startDoor()`, and the workerd lane calls the real handler with `DOOR_MODE: 'read-only'`
**THEN** DOOR-010's three proofs pass again, a share still carries the `PUBLIC_DOCS_ORIGIN` address, every `readOnlyHint: false` row is still refused under `read-only`, and `wrangler.jsonc` still sets the top-level var and still leaves preview without it

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door-documents.test.ts` |
| Test function | `DOOR-010-SAVE-READ-WRITER` (the same file's `DOOR-010-MISS-SHAPE` and `DOOR-010-TOO-LARGE` are the other two proofs) |
| Tier | `integration` |
| Verification service | `real wrangler dev on a run-scoped local D1 with the real operator CLI issuing keys` |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real `wrangler dev` on a run-scoped local D1 with the real operator CLI issuing keys
- **negative control** — would fail if:
  - the `--var DOOR_MODE:live` pair is dropped from `startDoor()`'s argv (RED proof, TC-6)
  - the fix removes the top-level var instead of overriding it at the call site, leaving production unlocked
  - the harness switches to `--env preview`, so the lane stops exercising the package's default config
  - `admission.ts` is weakened so a live boot saves for the wrong reason
  - `--var` replaced the whole `vars` map, so `PUBLIC_DOCS_ORIGIN` vanished and `share_document` built a broken URL
- **evidence**: api_response, db_query (capture required: True)
- **case 1** — start `node_pool_local_archive` · actor: api_client
  - step: boot the door through `startDoor()` and `tools/call store_document` as write-a
  - step: `tools/call get_document` for the id just stored
  - step: `tools/call store_document` one byte over `MAX_ROW_BYTES`
  - step: `tools/call share_document` as write-a and read `shareUrl`
  - step: in the workerd lane, call `store_document` as write-a with `DOOR_MODE: 'read-only'`
  - step: parse the `WRANGLER_JSONC` binding's text
  - must_observe: the store returns a `documentId` and D1 holds the row, its passages, its FTS rows and one pending `embedding_jobs` row
  - must_observe: the read returns the pre-split 13-key shape with its creating `writer`
  - must_observe: the oversized save is refused `PAYLOAD_TOO_LARGE` naming the cap and stores nothing
  - must_observe: `shareUrl` begins with `https://docs.holocrnlib.com`
  - must_observe: the read-only call is refused `ARCHIVE_READ_ONLY` with the documents count unchanged
  - must_observe: the config text's top-level `vars.DOOR_MODE` is `read-only` and `env.preview.vars` has no `DOOR_MODE`
  - must_not_observe: `ARCHIVE_READ_ONLY` on the live node-pool boot
  - must_not_observe: an empty `shareUrl` or one missing the public docs origin
  - must_not_observe: any diff to `packages/archive/wrangler.jsonc`

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | DOOR-010's three proofs pass 3/3 again on a plain node-pool boot: save-read-writer, miss-shape and too-large. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts` |
| TC-2 | `share_document` still builds `shareUrl` equal to `PUBLIC_DOCS_ORIGIN + /d/ + token`, proving `--var` overrides only `DOOR_MODE` and keeps the rest of `vars`. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-share.test.ts` |
| TC-3 | Every node-pool door file the package's `test:door` script runs is green again. | AC-1 | regression | `pnpm -C packages/archive run test:door` |
| TC-4 | The workerd CFW-007 proof is untouched and still refuses every `readOnlyHint: false` row under `DOOR_MODE=read-only`, still answers `KEY_SCOPE_MISSING` after the scope check, and still saves with the var unset. | AC-1 | error_case | `pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/cfw007-write-lock.e2e.test.ts -t CFW-007-WRITE-LOCK` |
| TC-5 | `wrangler.jsonc` is byte-identical to the candidate, so the production lock the reviewer approved cannot drift in this fix. | AC-1 | edge_case | `git diff bb6e3a272489ee9da1f94c894ad0150f5052bb2e -- packages/archive/wrangler.jsonc` → empty output |
| TC-6 | The override is load-bearing: with the `--var DOOR_MODE:live` pair removed, TC-1 fails 3/3 with `ARCHIVE_READ_ONLY`. | AC-1 | error_case | remove the pair, then `pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts`; capture under `.tmp/FIX-CFW-007-1/red/` |
| TC-7 | CFW-007's contract lists five write-allowed paths, in both its bullet list and its contract JSON, and the constraint line says five. | AC-1 | edge_case | `grep -c "packages/archive/src/door/endpoint.ts" .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-CFW-007.md` → 2 |

## READING LIST (canonical pattern first)

- `packages/archive/tests/harness/door-harness.ts` :366-410 - `startDoor()`: the one argv site this fix changes
- `packages/archive/vitest.config.ts` :15-30 - the node-pool lane: one file at a time on one fixed port
- `packages/archive/vitest.workers.config.ts` :1-60 - the workerd lane, and the `WRANGLER_JSONC` binding
- `packages/archive/src/door/admission.ts` :whole file - `ARCHIVE_READ_ONLY`, `READ_ONLY_MODE` and the check order
- `packages/archive/wrangler.jsonc` :70-105 - the top-level `vars` and the `env.preview` restatement
- `.spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-CFW-007.md` :17-29, :110-117, :333-341 - the three hunks
- `AGENTS.md` § Deploy Policy → Archive Worker - the documented production command this fix keeps working
- `.github/workflows/archive-door.yml` :40-90 - the three CI lanes and what each runs

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/tests/harness/door-harness.ts (MODIFY)
- .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-CFW-007.md (MODIFY — 3 hunks only)

**WRITE-PROHIBITED**

- packages/archive/wrangler.jsonc
- packages/archive/src/door/admission.ts
- packages/archive/src/door/endpoint.ts
- packages/archive/tests/sprint-01/cfw007-write-lock.e2e.test.ts
- packages/archive/vitest.workers.config.ts
- packages/archive/vitest.config.ts
- packages/archive/src/door/tools/**
- packages/platform/**
- packages/web/**

## CAPABILITY CHAIN

- **touches**: CAP-KEY-01, CAP-CUT-01, CAP-MIGR-01
- **provide**: a node-pool door boot that is explicitly live, so every DOOR-* write proof keeps its writes while the config still declares the production lock
- **provide**: a CFW-007 contract whose write scope matches what AC-1 actually needs
- **consume**: the top-level `DOOR_MODE` var and the `env.preview` restatement (DOOR-021, CFW-007)
- **consume**: the single admission decision point keyed on `readOnlyHint` (DOOR-006, CFW-007)
- **consume**: `startDoor()` as the only place the node-pool lane spawns the Worker (DOOR-016)
- **boundary_contract**: the production deploy command `npx wrangler deploy` still ships a locked door; the lock lives in the top-level `vars`, never in an environment block
- **boundary_contract**: `wrangler.jsonc` does not change in this fix, so the reviewed production posture is bit-identical
- **boundary_contract**: the lock is proven where it belongs — the workerd lane passing `DOOR_MODE: 'read-only'` through the real handler — and the config is proven by reading `wrangler.jsonc`'s own text inside that runtime
- **boundary_contract**: `--var` overrides one key and leaves `DOOR_URL` and `PUBLIC_DOCS_ORIGIN` intact, so `share_document` URLs stay correct

## DESIGN / CODE PATTERN

- ORDER: RED (remove the override, watch DOOR-010 fail 3/3), then the argv pair, then GREEN on TC-1..TC-4, then the contract hunks, then the lint/typecheck gates.
- The RED capture and TC-1 share one command, so the evidence pair is the same experiment run twice.

**Pattern:** declare production's intent in the config where the deploy reads it, and state the local boot's intent at the one call site that spawns it. Two statements, each in the place that reads it, neither hidden.

**Pattern source:** `packages/archive/tests/harness/door-harness.ts` — the file already documents every boot decision in its header comment; the override is one more such decision.

**Anti-pattern:** a `.dev.vars` file that only some machines have; an `--env` switch that silently moves sixteen files onto preview bindings; dropping the production var so the local lane passes.

### Verified mechanism (do not re-derive, do not weaken)

`wrangler dev --var KEY:VALUE` **merges and overrides**: the pair replaces that one key and keeps every other var. Verified 2026-11-02 against this repo's pinned wrangler `4.127.1` with a two-var throwaway config — booting `{ "DOOR_MODE": "read-only", "KEEP": "present" }` with `--var DOOR_MODE:live` answered `{"DOOR_MODE":"live","KEEP":"present"}`. TC-2 is the permanent in-suite proof of that merge (a share URL cannot be built without `PUBLIC_DOCS_ORIGIN`).

### Rejected alternatives

| Option | Why rejected |
|---|---|
| Move the var to `env.production.vars` | Fails **open**. `env.<name>` is only read with `--env <name>`; the documented production command is plain `npx wrangler deploy`, which reads the top-level config. The lock would silently not apply to production — the exact invariant CFW-007 exists to hold. It would also force AC-1's TC-6 assertion and AGENTS.md's deploy command to change. |
| Boot the node lane with `--env preview` | Two edits, not one (`createLocalArchive()`'s `wrangler d1 migrations apply` keys local D1 by the env's database id, so it must gain `--env preview` too), and it moves sixteen files onto preview bindings: the node-pool lane would stop exercising the package's default config it exists to exercise. |
| Commit a `.dev.vars` with `DOOR_MODE=live` | Invisible, per-machine by convention, and absent in CI — the lane would pass locally and stay red in `.github/workflows/archive-door.yml`. |
| Drop the top-level var; rely on the cutover switch later | Deletes CFW-007's whole deliverable and leaves production writable until Sprint 08. |
| Weaken `admission.ts` or the workerd test | Green bought by removing the check. Forbidden by CRITICAL CONSTRAINTS and caught by AC-1's negative control. |

## AGENT INSTRUCTIONS (TDD Flow)

1. Capture RED: comment out the two `--var DOOR_MODE:live` arguments, run TC-1's command, save stdout under `.tmp/FIX-CFW-007-1/red/`. Expect 3 failed cases, `ARCHIVE_READ_ONLY` in each.
2. Restore the pair; run TC-1 and save under `.tmp/FIX-CFW-007-1/green/`. Expect 3 passed.
3. Run TC-2, TC-3, TC-4 and save each log. TC-3 is the long one — expect tens of minutes with `fileParallelism: false`; capture with a 45-minute timeout and do not shorten it by lowering parallelism or retries.
4. Apply the three contract hunks. `git diff --stat` on `TASK-CFW-007.md` must read `+5 −2`.
5. Run the lint and typecheck gates.
6. Report the RED and GREEN paths, the five command exits, and the `git diff --stat` line for the contract file.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| TC-6 RED | remove the `--var` pair, then `pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts` | 3 failed, each citing `ARCHIVE_READ_ONLY` |
| TC-1 | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts` | 3 passed, 0 failed |
| TC-2 | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-share.test.ts` | all passed |
| TC-3 | `pnpm -C packages/archive run test:door` | all passed |
| TC-4 | `pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/cfw007-write-lock.e2e.test.ts -t CFW-007-WRITE-LOCK` | 1 passed, 0 failed |
| TC-5 | `git diff bb6e3a272489ee9da1f94c894ad0150f5052bb2e -- packages/archive/wrangler.jsonc` | empty |
| TC-7 | `grep -c "packages/archive/src/door/endpoint.ts" .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-CFW-007.md` | 2 |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/tests/harness/door-harness.ts` | exit 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: the fix turns on how Wrangler resolves vars across `dev` boots and environments, and on keeping one Worker var's production meaning while overriding it locally.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/FIX-CFW-007-1/red/` and `.tmp/FIX-CFW-007-1/green/`
- the five command exits above, captured before any log is reformatted
- `git diff --stat` for `TASK-CFW-007.md` showing exactly `+5 −2`
- no stub, no mock, no skipped test, no lowered timeout or retry, no `--no-verify`

## REVIEW CRITERIA

- `git diff --name-only d5ec8ab4..HEAD` is a subset of the six product paths plus the one contract file listed in SPECIFICATION § Effective write allowance
- `packages/archive/wrangler.jsonc` is unchanged from `bb6e3a27` (TC-5), so the production lock is exactly what was reviewed
- `startDoor()` holds exactly one override pair and no `--env` switch, with its reason documented in the file
- TC-3's log covers the door files `test:door` selects, and none of them reports `ARCHIVE_READ_ONLY` on a live boot
- the workerd CFW-007 proof still refuses every `readOnlyHint: false` row (TC-4)
- `TASK-CFW-007.md`'s diff is three hunks, `+5 −2`, and AC-1's text is unmodified
- the RED capture exists and shows the override is load-bearing (TC-6)

## DEPENDENCIES

- Depends on: DOOR-016 (the harness), DOOR-002 (the node-pool lane), DOOR-010 (the failing proof), DOOR-021 and DOOR-023 (the preview environment and the workerd lane)
- Blocks: CFW-007 acceptance; DOOR-018
- Supersedes: nothing — CFW-007's AC-1 stays valid verbatim

## CODING STANDARDS

- AGENTS.md Deploy Policy → Archive Worker
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- human_test_hook: production-door-refuses-writes-before-the-switch. Gate step 35 exercises CFW-007; it runs against the deployed production door, where the top-level var applies, and is unaffected by this fix.
- The two extra CFW-007 paths were always load-bearing: `endpoint.ts` is the only place a Worker var reaches the admission decision, and `vitest.workers.config.ts` is the only place the AC-1 proof can read `wrangler.jsonc` from inside workerd.
- A future node-pool proof of the read-only boot would need an escape hatch on `startDoor()` (for example a `doorMode` option). This task deliberately does not add one: unused option surface is not this fix's job, and the lock is already proven end to end in the workerd lane.
- KNOWN PRE-EXISTING, NOT THIS FIX: the package's node-pool `vitest.config.ts` includes `tests/sprint-*/**/*.test.ts` but excludes only `node_modules`, `dist` and `.wrangler`, so a bare `pnpm -C packages/archive exec vitest run` also collects the workerd files and dies at collection with `Cannot find package 'cloudflare:test'` — reproduced at this candidate on `tests/sprint-01/door023-runtime-lane.test.ts` (1 failed suite, 0 tests). It predates CFW-007, CFW-007 adds one more file to that set, and CI is unaffected because `.github/workflows/archive-door.yml` runs `pnpm run test:door` rather than a bare run. It needs its own task; do not fold it into this fix, and do not read it as a regression from this fix.
- FUSION F7 unchanged: `door-harness.ts` gains no other writer, and `wrangler.jsonc` writers stay DOOR-002, DOOR-021, CFW-007, DOOR-018.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "FIX-CFW-007-1",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "node_pool_local_archive": {
   "description": "the node-pool door's own run-scoped local archive: a temp local D1 migrated by `wrangler d1 migrations apply --local`, client rows written by the real `holo clients issue --local`, and the real `wrangler dev` booted on port 8791 against that same --persist-to directory",
   "seed_method": "live_boot_fixture",
   "records": [
    "documents count 0 before any call",
    "client write-a holds archive:read,archive:write",
    "the dev boot carries DOOR_MODE=live through --var while DOOR_URL and PUBLIC_DOCS_ORIGIN still come from wrangler.jsonc"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the CFW-007 candidate bb6e3a27 and node_pool_local_archive WHEN the node-pool door lane boots the archive Worker with the fix in startDoor(), and the workerd lane calls the real handler with DOOR_MODE 'read-only' THEN DOOR-010's three proofs pass again, a share still carries the PUBLIC_DOCS_ORIGIN address, every readOnlyHint false row is still refused under read-only, and wrangler.jsonc still sets the top-level var and still leaves preview without it",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door-documents.test.ts",
   "test_function": "DOOR-010-SAVE-READ-WRITER",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts",
   "test_tier": "integration",
   "verification_service": "real wrangler dev on a run-scoped local D1 with the real operator CLI issuing keys",
   "surface_policy": null,
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real wrangler dev on a run-scoped local D1 with the real operator CLI issuing keys",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the --var DOOR_MODE:live pair is dropped from startDoor's argv",
      "the fix removes the top-level var instead of overriding it at the call site, leaving production unlocked",
      "the harness switches to --env preview, so the lane stops exercising the package's default config",
      "admission.ts is weakened so a live boot saves for the wrong reason",
      "--var replaced the whole vars map, so PUBLIC_DOCS_ORIGIN vanished and share_document built a broken URL"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "db_query"
     ],
     "examples": [
      "tool result with documentId",
      "count query on documents",
      "shareUrl"
     ],
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "node_pool_local_archive",
      "action": {
       "actor": "api_client",
       "steps": [
        "boot the door through startDoor() and tools/call store_document as write-a",
        "tools/call get_document for the id just stored",
        "tools/call store_document one byte over MAX_ROW_BYTES",
        "tools/call share_document as write-a and read shareUrl",
        "in the workerd lane, call store_document as write-a with DOOR_MODE read-only",
        "parse the WRANGLER_JSONC binding's text"
       ]
      },
      "end_state": {
       "must_observe": [
        "the store returns a documentId and D1 holds the row, its passages, its FTS rows and one pending embedding_jobs row",
        "the read returns the pre-split 13-key shape with its creating writer",
        "the oversized save is refused PAYLOAD_TOO_LARGE naming the cap and stores nothing",
        "shareUrl begins with https://docs.holocrnlib.com",
        "the read-only call is refused ARCHIVE_READ_ONLY with the documents count unchanged",
        "the config text's top-level vars.DOOR_MODE is read-only and env.preview.vars has no DOOR_MODE"
       ],
       "must_not_observe": [
        "ARCHIVE_READ_ONLY on the live node-pool boot",
        "an empty shareUrl or one missing the public docs origin",
        "any diff to packages/archive/wrangler.jsonc"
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
   "description": "DOOR-010's three proofs pass 3/3 again on a plain node-pool boot: save-read-writer, miss-shape and too-large.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "share_document still builds shareUrl equal to PUBLIC_DOCS_ORIGIN + /d/ + token, proving --var overrides only DOOR_MODE and keeps the rest of vars.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-share.test.ts"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "Every node-pool door file the package's test:door script runs is green again.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive run test:door"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The workerd CFW-007 proof is untouched and still refuses every readOnlyHint false row under DOOR_MODE read-only, still answers KEY_SCOPE_MISSING after the scope check, and still saves with the var unset.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/cfw007-write-lock.e2e.test.ts -t CFW-007-WRITE-LOCK"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "wrangler.jsonc is byte-identical to the candidate, so the production lock the reviewer approved cannot drift in this fix.",
   "maps_to_ac": "AC-1",
   "verify": "git diff bb6e3a272489ee9da1f94c894ad0150f5052bb2e -- packages/archive/wrangler.jsonc"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "The override is load-bearing: with the --var DOOR_MODE:live pair removed, TC-1 fails 3/3 with ARCHIVE_READ_ONLY.",
   "maps_to_ac": "AC-1",
   "verify": "remove the pair, then pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "CFW-007's contract lists five write-allowed paths, in both its bullet list and its contract JSON, and the constraint line says five.",
   "maps_to_ac": "AC-1",
   "verify": "grep -c \"packages/archive/src/door/endpoint.ts\" .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-CFW-007.md"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/tests/harness/door-harness.ts",
   ".spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-CFW-007.md"
  ],
  "write_prohibited": [
   "packages/archive/wrangler.jsonc",
   "packages/archive/src/door/admission.ts",
   "packages/archive/src/door/endpoint.ts",
   "packages/archive/tests/sprint-01/cfw007-write-lock.e2e.test.ts",
   "packages/archive/vitest.workers.config.ts",
   "packages/archive/vitest.config.ts",
   "packages/archive/src/door/tools",
   "packages/platform",
   "packages/web"
  ]
 }
}
-->
