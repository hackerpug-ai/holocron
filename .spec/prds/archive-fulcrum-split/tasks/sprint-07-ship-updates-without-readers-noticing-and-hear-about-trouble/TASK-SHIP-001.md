# SHIP-001 — A broken archive version is refused at the promotion gate, the previous version keeps serving, and a good one moves to full traffic in steps

> Sprint: [`sprint-07-ship-updates-without-readers-noticing-and-hear-about-trouble`](./SPRINT.md) · Wave: B
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> POINTS: 8 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

Proposed By: cloudflare-workers-planner

## BACKGROUND

**Problem.** Archive deploys have no promotion gate. A version goes live with `npx wrangler deploy` and nothing judges it first, which is how one bad deploy took the public pages down for six days.

**Why it matters.** UC-ARCH-05 AC-2 (T-ARCH-020): when an archive update fails, the previous version keeps serving. CAP-DEPL-01 makes the hops explicit: upload a version, judge it on its own address, move traffic gradually, roll back in one command. Gate steps 16 to 20, 25 and 26 read it.

**Current.** `packages/archive/package.json` has `deploy` = `wrangler deploy` and `check:deploy-migrations`. `AGENTS.md` lines 341-375 tell the operator to run `npx wrangler deploy --env preview` and then `npx wrangler deploy`. `packages/archive/wrangler.jsonc` sets no `preview_urls`. DPRB-002 provides the write-free candidate-door check and SHIP-002 provides `checkForwardOnly`.

**Desired.** `pnpm -C packages/archive run promote` uploads the entry as a version that takes no traffic, judges it on its Version Preview URL, and only on a pass moves traffic 10%, 50%, 100% with a check after each step. A failed check at any point leaves or restores the previous version and exits 1.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Create `scripts/promote-archive.mjs` and the `promote` script in `packages/archive/package.json`. Flags: `--name <worker>` (default `holocron-archive`), `--env <name>` (default none) and `--var K:V` (passed to `wrangler versions upload`; any unknown flag after `--` goes there too). The check key is `PROMOTE_KEY`, default `HOLO_KEY_PROMOTION` read from the ignored `.env`.
- MUST: Order: record the version serving now (from `wrangler deployments status`), run `check:deploy-migrations` for the target, run SHIP-002's `checkForwardOnly`, `wrangler versions upload`, then run DPRB-002's `pnpm -C packages/archive run check:candidate-door <version-preview-url>/mcp` with `DOOR_TARGET_KEY` set from the check key.
- MUST: On a check exit of 1 or 2: print the check's lines and `PROMOTION REFUSED: <candidate id> was not deployed`, run no `wrangler versions deploy`, and exit 1. The refusal leaves `wrangler deployments status` exactly as it was.
- MUST: On exit 0: move traffic with `wrangler versions deploy <candidate>@10 <previous>@90`, then `@50`, then `@100`. After 10% and 50% run the check on the candidate's Version Preview URL only, because the Worker's own address then serves both versions and the check's `catalog` line compares with the candidate's checkout. After 100%, once `wrangler deployments status` shows `(100%) <candidate id>` and 30 seconds have passed, also run it on the Worker's own address. Print `<N>%: candidate door: PASS` after each.
- MUST: On a failed check after a traffic step: run `wrangler rollback <previous id>`, print `ROLLED BACK to <previous id>` and exit 1. On success print `PROMOTED <candidate id>` and exit 0.
- MUST: Set `preview_urls` to `true` at the top level and in `env.preview` of `packages/archive/wrangler.jsonc`, so every uploaded version has a Version Preview URL. Verify at implementation that `wrangler versions upload` prints one; if it does not, report the task blocked with the output.
- MUST: Replace the Archive Worker deploy section of `AGENTS.md` (lines 341-375) with the promote command, keeping `pnpm run check:deploy-migrations` as step 0 and the two migration-repair commands.
- MUST: The door loop must not count Cloudflare's own not-yet-routed page as a failed answer. A session failure whose body is Cloudflare's error page — `error_code`, `error_name`, `Error 1xxx: Cloudflare Error` or `cloudflare_error`, except 1019, 1101 and 1102, which are the Worker itself running and failing — is retried after the poll interval and recorded as a failure only once a fixed settling deadline measured from the loop's start has passed, or when the body is not Cloudflare's page. A real door failure is still one failed answer: a 5xx from the door, a refused key and a wrong tool list all count, and the case still fails on any of them.
- MUST: The settling wait must prove the name is routable on more than one connection. Each routability probe is sent on its own connection (`connection: close`), so the streak counts distinct connections rather than one pooled socket, and the wait stays bounded: it prints its own `routable after` line and the case fails with that line when the name never becomes routable.
- MUST: `scripts/promote-archive.mjs` uses the same settling method before each check, so a healthy candidate cannot be refused, or a good version rolled back, on an edge's 1042 page.
- NEVER: Run `wrangler versions deploy` or `wrangler deploy` before the candidate check has exited 0.
- NEVER: Touch `holocron-monitor` or `holocron-web`: no archive deploy may stop the watch or the pages.
- NEVER: Print or log a key (`PROMOTE_KEY`, `HOLO_KEY_PROMOTION`) or read it from argv.
- NEVER: Edit `packages/archive/src/**`, any migration, or any existing test.
- NEVER: Replace the check with a dry run, a local `wrangler dev` boot or a stub that reports PASS.
- STRICTLY: Name the cases `FLOW-ARCH05-broken-deploy-previous-serves`, `SHIP-GOOD-PROMOTES-GRADUALLY` and `SHIP-REGRESSION-ROLLS-BACK` at the start of their `it()` titles, in `promotion-gate.e2e.test.ts`.
- STRICTLY: The proofs deploy a run-scoped ship Worker `hm-ship-<run>` with the preview stack's bindings, never `holocron-archive` or `holocron-archive-preview`, and delete the Worker and its client on every terminal path.
- STRICTLY: The broken candidate is an upload with a blank public address: `--var 'PUBLIC_DOCS_ORIGIN: '`. The door then answers HTTP 500, so the candidate boots and is refused at the check, not before it.

## SPECIFICATION

**Objective:** Add the archive promotion gate: an upload that is judged on its own address before it can take traffic, staged traffic with a check after each step, and a rollback on a failed check.

**Success state:** `FLOW-ARCH05-broken-deploy-previous-serves` passes: promoting an upload with a blank `PUBLIC_DOCS_ORIGIN` exits 1 with `PROMOTION REFUSED`, `handshake: FAIL DOOR_HTTP HTTP 500` and `candidate door: FAIL`; deployments status keeps exactly the previous version at 100%; a real MCP client opening the ship Worker every second sees 0 failures. `SHIP-GOOD-PROMOTES-GRADUALLY` passes: `10%`, `50%`, `100%` each followed by `candidate door: PASS`, then `PROMOTED`, and one `wrangler rollback` restores the previous version. `SHIP-REGRESSION-ROLLS-BACK` passes: a client revoked after the first step triggers `ROLLED BACK to <previous id>` and exit 1.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **shipped_good_door** (cli): A run-scoped ship Worker `hm-ship-<run>` deployed from this tree with `wrangler deploy --env preview --name hm-ship-<run>` so it carries the preview stack's real bindings, serving at 100% as the previous version; one read-only client issued by `holo clients issue s6-<run> --scopes archive:read --env preview`; a real MCP client able to open a session and list tools. The Worker and the client are deleted on every terminal path.
  - 1 deployed version at `100%` on the ship Worker
  - 1 client row issued by the CLI
  - 0 other versions on the ship Worker

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A broken archive version is refused at the gate and the previous version keeps serving [PRIMARY]

**GIVEN** A run-scoped ship Worker `hm-ship-<run>` deployed from this tree with `wrangler deploy --env preview --name hm-ship-<run>` so it carries the preview stack's real bindings, serving at 100% as the previous version; one read-only client issued by `holo clients issue s6-<run> --scopes archive:read --env preview`; a real MCP client ...  
**WHEN** record `wrangler deployments status` and `wrangler versions list` for the ship Worker; start a loop that opens a real MCP session on the ship Worker every second and lists tools, and reads the circulating share page every 10 seconds; run `node scripts/promote-archive.mjs --name <ship Worker> --env preview --var 'PUBLIC_DOCS_ORIGIN: '` (the upload carries a blank public address, so the candidate's door answers HTTP 500); read deployments status and versions list again, then stop the loop  
**THEN** the command exits 1 and prints `PROMOTION REFUSED: ` followed by the candidate version id; the output prints `handshake: FAIL DOOR_HTTP HTTP 500` and `candidate door: FAIL`; `wrangler deployments status` still lists exactly the previous version id at `100%`; `wrangler versions list` holds the candidate version id and no deployment holds it; the MCP loop recorded at least 20 answers, each listing the same tool names as before, and 0 failed answers; the share page answered `200` on every sample (context only: today the share pages do not depend on this Worker)

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `FLOW-ARCH05-broken-deploy-previous-serves` |
| Test file | `packages/archive/tests/sprint-06/promotion-gate.e2e.test.ts` |
| Test function | `FLOW-ARCH05-broken-deploy-previous-serves` |
| Tier | `e2e` |
| Verification service | real Cloudflare Workers on the operator's account: a run-scoped ship Worker deployed from this tree with the preview stack's real D1, R2, Vectorize and AI bindings, real `wrangler versions upload` and `wrangler versions deploy`, the real DPRB-002 check `check:candidate-door` against each Version Preview URL, a client issued by the real `holo clients issue --env preview`, and a real MCP client over Streamable HTTP |
| Surface policy | `.spec/e2e-policy/archive-promotion-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t FLOW-ARCH05-broken-deploy-previous-serves` |
| Positive example | promoting an upload with a blank `PUBLIC_DOCS_ORIGIN` exits 1 with `PROMOTION REFUSED`, and deployments status still lists only the previous version at 100% |
| RED input | today `pnpm -C packages/archive run promote` is not a script: pnpm prints `Missing script: "promote"` and a broken version can only be deployed or not by hand |

SCENARIO_SUMMARY: A candidate whose door answers 500 is uploaded to the throwaway ship Worker and refused on its own address while a real MCP client keeps listing tools and the deployment list stays unchanged.

### AC-2 — A good version moves to full traffic in 10%, 50%, 100% steps and one command reverses it

**GIVEN** A run-scoped ship Worker `hm-ship-<run>` deployed from this tree with `wrangler deploy --env preview --name hm-ship-<run>` so it carries the preview stack's real bindings, serving at 100% as the previous version; one read-only client issued by `holo clients issue s6-<run> --scopes archive:read --env preview`; a real MCP client ...  
**WHEN** run `node scripts/promote-archive.mjs --name <ship Worker> --env preview` with the real entry; read the deployments list after each stage; run `wrangler rollback <previous id>` and read deployments status  
**THEN** the output lists `10%`, `50%`, `100%` in that order, each followed by `candidate door: PASS`, then `PROMOTED <new version id>` and exit 0; deployments status lists the new version id at `100%`; after the rollback the previous id is at `100%`

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-06/promotion-gate.e2e.test.ts` |
| Test function | `SHIP-GOOD-PROMOTES-GRADUALLY` |
| Tier | `e2e` |
| Verification service | real Cloudflare Workers on the operator's account: a run-scoped ship Worker deployed from this tree with the preview stack's real D1, R2, Vectorize and AI bindings, real `wrangler versions upload` and `wrangler versions deploy`, the real DPRB-002 check `check:candidate-door` against each Version Preview URL, a client issued by the real `holo clients issue --env preview`, and a real MCP client over Streamable HTTP |
| Surface policy | `.spec/e2e-policy/archive-promotion-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t SHIP-GOOD-PROMOTES-GRADUALLY` |
| Positive example | promoting the unmodified door prints `candidate door: PASS`, then `10%`, `50%` and `100%` each followed by `candidate door: PASS`, and `wrangler rollback <previous id>` puts the previous version back at 100% |
| RED input | a promotion script that only wraps `wrangler deploy` has no staged traffic and no gate |

SCENARIO_SUMMARY: The unmodified door passes the check, moves 10%, 50%, 100% with a check after each, and one rollback command puts the previous version back.

### AC-3 — A failed check after a traffic step rolls back and exits 1

**GIVEN** A run-scoped ship Worker `hm-ship-<run>` deployed from this tree with `wrangler deploy --env preview --name hm-ship-<run>` so it carries the preview stack's real bindings, serving at 100% as the previous version; one read-only client issued by `holo clients issue s6-<run> --scopes archive:read --env preview`; a real MCP client ...  
**WHEN** issue a client with the real CLI and pass its key as `PROMOTE_KEY`; run the promotion; revoke that client with `holo clients revoke` as soon as the script prints `10%`; read the output, the exit code and deployments status  
**THEN** the output prints `10%: candidate door: FAIL` and then `ROLLED BACK to ` followed by the previous version id; the exit code is 1; deployments status lists the previous version id at `100%` and no split

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-06/promotion-gate.e2e.test.ts` |
| Test function | `SHIP-REGRESSION-ROLLS-BACK` |
| Tier | `e2e` |
| Verification service | real Cloudflare Workers on the operator's account: a run-scoped ship Worker deployed from this tree with the preview stack's real D1, R2, Vectorize and AI bindings, real `wrangler versions upload` and `wrangler versions deploy`, the real DPRB-002 check `check:candidate-door` against each Version Preview URL, a client issued by the real `holo clients issue --env preview`, and a real MCP client over Streamable HTTP |
| Surface policy | `.spec/e2e-policy/archive-promotion-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t SHIP-REGRESSION-ROLLS-BACK` |
| Positive example | when the check's client is revoked right after the first traffic step, the script prints `ROLLED BACK to <previous id>` and exits 1, and deployments status lists the previous id at 100% |
| RED input | a regression found while traffic is splitting must not be left for a person to find |

SCENARIO_SUMMARY: The check's client is revoked after the first step, the next check fails, and the script rolls back to the previous version and exits 1.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | the command exits 1 and prints `PROMOTION REFUSED: ` followed by the candidate version id. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t FLOW-ARCH05-broken-deploy-previous-serves` |
| TC-2 | the output prints `handshake: FAIL DOOR_HTTP HTTP 500` and `candidate door: FAIL`. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t FLOW-ARCH05-broken-deploy-previous-serves` |
| TC-3 | `wrangler deployments status` still lists exactly the previous version id at `100%`. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t FLOW-ARCH05-broken-deploy-previous-serves` |
| TC-4 | `wrangler versions list` holds the candidate version id and no deployment holds it. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t FLOW-ARCH05-broken-deploy-previous-serves` |
| TC-5 | the output lists `10%`, `50%`, `100%` in that order, each followed by `candidate door: PASS`, then `PROMOTED <new version id>` and exit 0. | AC-2 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t SHIP-GOOD-PROMOTES-GRADUALLY` |
| TC-6 | deployments status lists the new version id at `100%`. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t SHIP-GOOD-PROMOTES-GRADUALLY` |
| TC-7 | after the rollback the previous id is at `100%`. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t SHIP-GOOD-PROMOTES-GRADUALLY` |
| TC-8 | the output prints `10%: candidate door: FAIL` and then `ROLLED BACK to ` followed by the previous version id. | AC-3 | error | `pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t SHIP-REGRESSION-ROLLS-BACK` |
| TC-9 | the exit code is 1. | AC-3 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t SHIP-REGRESSION-ROLLS-BACK` |
| TC-10 | deployments status lists the previous version id at `100%` and no split. | AC-3 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t SHIP-REGRESSION-ROLLS-BACK` |

## READING LIST (canonical pattern first)

- .spec/prds/archive-fulcrum-split/04-uc-arch.md :74-83 — UC-ARCH-05 acceptance criterion 2
- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md :56-56 — T-ARCH-020: a deliberately broken deploy; the previous version keeps serving
- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md :95-112 — pre-promotion lane: door check against the candidate version, promotion blocked on green
- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md :93-106 — CAP-DEPL-01 hops: versions upload, check on the version URL, gradual promotion, rollback
- packages/archive/wrangler.jsonc :1-113 — top level and env.preview both need preview_urls true so a Version Preview URL exists; preview restates every binding
- packages/archive/scripts/check-deploy-migrations.mjs :1-85 — the existing remote-migration check the promotion runs first
- packages/archive/tests/sprint-01/door018-reference-flow.e2e.test.ts :1-60 — how a deployed door is driven by the real CLI-issued key and the MCP SDK client
- AGENTS.md :341-375 — the Archive Worker deploy policy this task replaces with the promote command

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/scripts/promote-archive.mjs (NEW)
- packages/archive/package.json (MODIFY)
- AGENTS.md (MODIFY)
- packages/archive/wrangler.jsonc (MODIFY)
- packages/archive/tests/sprint-06/promotion-gate.e2e.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/archive/src/** - the door's code; read as the pattern, never changed
- packages/archive/migrations/** and packages/archive/tests/harness/** - read and used as they are
- packages/archive/scripts/check-forward-only-migrations.mjs - SHIP-002's; this task imports from it
- packages/archive/scripts/candidate-door.ts - DPRB-002's; this task runs it as a command
- packages/monitor/**, packages/web/** and packages/platform/** - other tasks' code

## CAPABILITY CHAIN

- **touches**: CAP-DEPL-01
- **prd**: UC-ARCH-05 AC-2, T-ARCH-020, CAP-DEPL-01, OBL-ARCH-05-2, OBL-ARCH-05-5, 11-e2e-testing.md (CI lanes: pre-promotion)
- **provide**: promotion command (`pnpm -C packages/archive run promote [-- --name <worker>] [--env preview] [--var K:V ...]`; unknown flags after `--` go to `wrangler versions upload`; exit 0 PROMOTED, exit 1 PROMOTION REFUSED or ROLLED BACK; the check key is `PROMOTE_KEY`, default `HOLO_KEY_PROMOTION` from the ignored `.env`)
- **consume**: forward-only migration check (SHIP-002 checkForwardOnly)
- **consume**: candidate-door check (DPRB-002 `pnpm -C packages/archive run check:candidate-door <version-url>/mcp`, env DOOR_TARGET_KEY, exit 0 PASS or 1 FAIL or 2 usage)
- **consume**: the `promotion` production client and HOLO_KEY_PROMOTION in .env (DPRB-002 gate step)
- **consume**: check:deploy-migrations (landed, Sprint 01)
- **boundary_contract**: a candidate is uploaded as a version with wrangler versions upload and takes no traffic until the script calls versions deploy; a refusal therefore leaves the deployment list unchanged
- **boundary_contract**: the candidate is judged on its own Version Preview URL by the DPRB-002 check, which makes no write; promotion happens only on exit 0, and on exit 1 or 2 the script prints the check's lines and runs no versions deploy
- **boundary_contract**: traffic moves 10%, 50%, 100%. After 10% and 50% the DPRB-002 check runs on the candidate's Version Preview URL only, because the Worker's own address then serves both versions and the check's `catalog` line compares with the candidate's checkout. After 100%, once `wrangler deployments status` shows `(100%) <candidate id>` and 30 seconds have passed, the check also runs on the Worker's own address. While traffic is split, the version-agnostic watch on the own address is the monitor's door probe (probeDoor: server `holocron-archive`, at least 1 tool), which `pnpm -C packages/monitor run status` reports. A failed check runs wrangler rollback to the version recorded before the upload
- **boundary_contract**: the script never touches holocron-monitor or holocron-web, so no archive deploy can stop the watch or the pages
- **boundary_contract**: remote migrations must already match migrations/ (check:deploy-migrations) and must be forward-only (SHIP-002) before an upload
- **boundary_contract**: packages/archive/wrangler.jsonc sets preview_urls true at the top level and in env.preview so every uploaded version has a Version Preview URL (this record holds that file)

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/04-uc-arch.md (UC-ARCH-05 acceptance criterion 2)
- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md (T-ARCH-020: a deliberately broken deploy; the previous version keeps serving)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md (pre-promotion lane: door check against the candidate version, promotion blocked on green)

**Interaction notes**

- DOOR_MODE: production carries `DOOR_MODE=read-only`, so a contract that wrote would be refused. DPRB-002's check makes no write, which is why a production candidate can be judged on production bindings.
- WHAT THE FLOW PROVES: agents using the door are protected from a bad archive version. The circulating share pages are polled beside it as context only: at this position no share page reads through the archive Worker, so a green poll is not the proof. The reader-protection proof for the website is RDR-003's. Proving a reader is protected from an archive deploy would need Sprint 05's staging reader, which is a roadmap dependency this sprint does not add.
- VARS: the preview Worker has drift on `DOOR_MODE` (wrangler warns during upload that a top-level var is missing from `env.preview.vars`). Do not copy `DOOR_MODE` into preview; production must stay locked and preview must stay writable.
- REGRESSION CASE: the proof revokes the check's client right after the script prints `10%`; the next check sees `KEY_REVOKED`, which is a real failure the script must act on.
- SETTLING, NOT THE ASSERTION: the flow's `0 failed answers` is the observation and it does not move. What moves is how the check establishes that a name created seconds ago is routable on every edge the loop will use. `waitUntilRoutable` (test lines 761-793) proves one pooled keyless connection answers ten times; `startDoorLoop` (lines 813-850) opens and closes a new StreamableHTTP transport every second and records Cloudflare's own `Error 1042 workers_dev_script_not_found` page as a failed answer at line 824. Cycle 2 raised the streak from one answer to ten and the same 1042 still reached the loop, so the constant is not the fault: the loop must tolerate Cloudflare's page for a bounded settling window and must still count a real door failure. `promote-archive.mjs`'s own wait (line 331, a five-answer streak) samples the same way and gets the same treatment, so a healthy candidate cannot be refused on an edge's 1042 page.

**Pattern:**

```
const prev = currentVersion(name, env);
const cand = upload(name, env, passthrough);
const verdict = run('pnpm', ['run', 'check:candidate-door', cand.previewUrl + '/mcp'], { DOOR_TARGET_KEY: key });
if (verdict.status !== 0) { print(verdict.stdout); console.log('PROMOTION REFUSED: ' + cand.id + ' was not deployed'); process.exit(1); }
for (const pct of [10, 50, 100]) { deploy(cand.id, pct, prev); /* check, rollback on failure */ }
```

**Pattern source:** packages/archive/scripts/check-deploy-migrations.mjs; packages/archive/tests/sprint-01/door018-reference-flow.e2e.test.ts lines 1-60

**Anti-pattern:** A script that wraps `wrangler deploy`; a gate that checks only that the upload succeeded; a rollback that is printed and not run; the Worker's own address checked while traffic is split.

## AGENT INSTRUCTIONS (TDD Flow)

Read the archive's wrangler config, `check-deploy-migrations.mjs` and the deploy section of `AGENTS.md`. Write `promotion-gate.e2e.test.ts` first and capture the flow's RED with `run_flow.py --expect red`: `pnpm run promote` is not a script. Then write the command and turn all three cases GREEN with their locked commands. Never write the script before the RED is on disk. DPRB-002's check and SHIP-002's function are consumed as landed; if either is missing, report the task blocked with the failing command instead of replacing it. The settling change is a change to the check, not to the product: keep the refusal, the 10/50/100 steps, the rollback and every assertion exactly as they are, and prove the flake is gone by running the locked AC-1 command at least three times on fresh names, all three green, with each run's `routable after` line and its `door answers during the gate` line in the log.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| RED FLOW-ARCH05-broken-deploy-previous-serves | `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/archive-fulcrum-split/tasks/sprint-07-ship-updates-without-readers-noticing-and-hear-about-trouble --flow FLOW-ARCH05-broken-deploy-previous-serves --expect red` | exit non-zero: today `pnpm -C packages/archive run promote` is not a script: pnpm prints `Missing script: "promote"` and a broken version can only be deployed or not by hand | the monitor tree as it stands before this task's code, with the test written |
| GREEN AC-1 | `pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t FLOW-ARCH05-broken-deploy-previous-serves` | exit 0 | promoting an upload with a blank `PUBLIC_DOCS_ORIGIN` exits 1 with `PROMOTION REFUSED`, and deployments status still lists only the previous version at 100% |
| GREEN AC-2 | `pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t SHIP-GOOD-PROMOTES-GRADUALLY` | exit 0 | promoting the unmodified door prints `candidate door: PASS`, then `10%`, `50%` and `100%` each followed by `candidate door: PASS`, and `wrangler rollback <previous id>` puts the previous version back at 100% |
| GREEN AC-3 | `pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t SHIP-REGRESSION-ROLLS-BACK` | exit 0 | when the check's client is revoked right after the first traffic step, the script prints `ROLLED BACK to <previous id>` and exits 1, and deployments status lists the previous id at 100% |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/scripts/promote-archive.mjs packages/archive/package.json packages/archive/tests/sprint-06/promotion-gate.e2e.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where packages/monitor and packages/archive import nothing from packages/platform or packages/web |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: Version upload, staged traffic, rollback and Worker bindings are the Workers deploy domain; the script is the pre-promotion lane of the PRD's CI plan, run from the operator's laptop.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/SHIP-001/cycle-N/`
- the GREEN logs hold the observations the scenarios name and hold no key, webhook address or token
- three consecutive green runs of the locked AC-1 command on fresh `hm-ship-<run>` names, each log holding its `routable after` line and its `door answers during the gate` line
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- The refused candidate never appears in a deployment and the previous version is the only one at 100%
- The check ran on the candidate's Version Preview URL, and the Worker's own address was checked only at 100%
- The regression case ran a real rollback, not a printed one
- No key appears in any log, argument or file
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** SHIP-002 (the checkForwardOnly function the promotion imports and runs before any upload)
- **Blocks:** none

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

WAITS ON (open owner questions): 4 (adding the `promotion` read-only client to the production door) for the check key in the gate steps; 2 (the production drill window) for gate steps 18, 25 and 26, which upload, promote and roll back on the production archive Worker. The automated proofs use a run-scoped ship Worker and wait on neither.

FUSION: this task owns FLOW-ARCH05-broken-deploy-previous-serves (F2), worded as protecting the door's agents. DPRB-002 stays a separate command that this script runs, so there is no dependency edge on it: its check is an output to test against, and DPRB-002 appears in the exercises of the refuse and promote steps. The broken-door fixture and the throwaway-client logic of the first plan are gone; the key comes from `PROMOTE_KEY`.

Size: the write list holds four non-test paths and the points are 8 because refusal, staged traffic and rollback share one piece of state: the version id recorded before the upload.

## Amendments

AMENDMENT 1 (2026-11-09) — the check's settling method only. Source: the owner's directive of 2026-11-09 — "At most ONE more review cycle each. A review that returns only non-blocking findings is a PASS — land it and record the findings as follow-ups on the sprint record. Do not open a further cycle for advisories. If the next cycle returns a BLOCKING defect you cannot fix inside that same cycle, record the task blocked with the exact reason and move on." — applied through the attempts_due decision `attempts_due:SHIP-001:start` and the triage `test` verdict for this route, whose target is "AC-1's check GREEN AC-1 / FLOW-ARCH05-broken-deploy-previous-serves — packages/archive/tests/sprint-06/promotion-gate.e2e.test.ts:761-806 (waitUntilRoutable's single-connection streak) and :813-861 (startDoorLoop records Cloudflare's Error 1042 page as a failed answer at :824); bound to AC-1's `0 failed answers` in TASK-SHIP-001.md:59".

This is a refine, not a split: the seam is one settling method shared by the fixture's wait, the door loop and the promotion script's own wait, and it is smaller than any split that would still deliver the task's promise.

What changed:

- Added three MUST lines to CRITICAL CONSTRAINTS: the door loop tolerates Cloudflare's own not-yet-routed page for a bounded settling window and still counts a real door failure; the routability probes span distinct connections; `promote-archive.mjs` uses the same settling method before each check.
- Added the `SETTLING, NOT THE ASSERTION` interaction note naming the exact seam: test lines 761-793 and 813-850 (the failure push at 824) and `promote-archive.mjs` line 331.
- Added the three-consecutive-green-runs requirement to AGENT INSTRUCTIONS and to EVIDENCE GATES.

What did not change: the objective; AC-1 to AC-3, TC-1 to TC-10 and every assertion in them, including AC-1's "at least 20 answers ... and 0 failed answers"; the FIXTURES; the real-Cloudflare verification services; the GUARDRAILS (WRITE-ALLOWED and WRITE-PROHIBITED byte for byte); the review criteria; the dependencies; the owned flow FLOW-ARCH05-broken-deploy-previous-serves and the gate steps that read it; the ORCHESTRATOR VERIFICATION PROTOCOL table; and the REQUIREMENT-CONTRACT block, which is unchanged.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "SHIP-001",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "shipped_good_door": {
   "description": "A run-scoped ship Worker `hm-ship-<run>` deployed from this tree with `wrangler deploy --env preview --name hm-ship-<run>` so it carries the preview stack's real bindings, serving at 100% as the previous version; one read-only client issued by `holo clients issue s6-<run> --scopes archive:read --env preview`; a real MCP client able to open a session and list tools. The Worker and the client are deleted on every terminal path.",
   "seed_method": "cli",
   "records": [
    "1 deployed version at `100%` on the ship Worker",
    "1 client row issued by the CLI",
    "0 other versions on the ship Worker"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN A run-scoped ship Worker `hm-ship-<run>` deployed from this tree with `wrangler deploy --env preview --name hm-ship-<run>` so it carries the preview stack's real bindings, serving at 100% as the previous version; one read-only client issued by `holo clients issue s6-<run> --scopes archive:read --env preview`; a real MCP client ... WHEN record `wrangler deployments status` and `wrangler versions list` for the ship Worker; start a loop that opens a real MCP session on the ship Worker every second and lists tools, and reads the circulating share page every 10 seconds; run `node scripts/promote-archive.mjs --name <ship Worker> --env preview --var 'PUBLIC_DOCS_ORIGIN: '` (the upload carries a blank public address, so the candidate's door answers HTTP 500); read deployments status and versions list again, then stop the loop THEN the command exits 1 and prints `PROMOTION REFUSED: ` followed by the candidate version id; the output prints `handshake: FAIL DOOR_HTTP HTTP 500` and `candidate door: FAIL`; `wrangler deployments status` still lists exactly the previous version id at `100%`; `wrangler versions list` holds the candidate version id and no deployment holds it; the MCP loop recorded at least 20 answers, each listing the same tool names as before, and 0 failed answers; the share page answered `200` on every sample (context only: today the share pages do not depend on this Worker)",
   "flow_ref": "FLOW-ARCH05-broken-deploy-previous-serves",
   "test_file": "packages/archive/tests/sprint-06/promotion-gate.e2e.test.ts",
   "test_function": "FLOW-ARCH05-broken-deploy-previous-serves",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t FLOW-ARCH05-broken-deploy-previous-serves",
   "positive_example": "promoting an upload with a blank `PUBLIC_DOCS_ORIGIN` exits 1 with `PROMOTION REFUSED`, and deployments status still lists only the previous version at 100%",
   "red_input": "today `pnpm -C packages/archive run promote` is not a script: pnpm prints `Missing script: \"promote\"` and a broken version can only be deployed or not by hand",
   "test_tier": "e2e",
   "verification_service": "real Cloudflare Workers on the operator's account: a run-scoped ship Worker deployed from this tree with the preview stack's real D1, R2, Vectorize and AI bindings, real `wrangler versions upload` and `wrangler versions deploy`, the real DPRB-002 check `check:candidate-door` against each Version Preview URL, a client issued by the real `holo clients issue --env preview`, and a real MCP client over Streamable HTTP",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/archive-promotion-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real Cloudflare Workers on the operator's account: a run-scoped ship Worker deployed from this tree with the preview stack's real D1, R2, Vectorize and AI bindings, real `wrangler versions upload` and `wrangler versions deploy`, the real DPRB-002 check `check:candidate-door` against each Version Preview URL, a client issued by the real `holo clients issue --env preview`, and a real MCP client over Streamable HTTP",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the gate is a no-op that always passes, so the broken candidate is deployed and the run-scoped Worker's deployment changes",
      "the gate checks only that the upload succeeded, so a candidate whose door answers HTTP 500 is promoted",
      "the refusal still runs `versions deploy`, so the candidate id appears in the deployments list",
      "the loop is stubbed to succeed, so an outage during the refusal would go unseen"
     ],
     "red_input": "today `pnpm -C packages/archive run promote` is not a script: pnpm prints `Missing script: \"promote\"` and a broken version can only be deployed or not by hand"
    },
    "evidence": {
     "forms": [
      "stdout",
      "event_log",
      "api_response"
     ],
     "examples": [],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a candidate whose door fails on its own address is refused, never deployed, and the previous version keeps answering a real MCP client throughout",
     "examples": [
      "`wrangler versions upload` followed by the candidate-door check on the Version Preview URL",
      "a refusal path that exits 1 before any `versions deploy`"
     ]
    },
    "cases": [
     {
      "start_ref": "shipped_good_door",
      "action": {
       "actor": "operator",
       "steps": [
        "record `wrangler deployments status` and `wrangler versions list` for the ship Worker",
        "start a loop that opens a real MCP session on the ship Worker every second and lists tools, and reads the circulating share page every 10 seconds",
        "run `node scripts/promote-archive.mjs --name <ship Worker> --env preview --var 'PUBLIC_DOCS_ORIGIN: '` (the upload carries a blank public address, so the candidate's door answers HTTP 500)",
        "read deployments status and versions list again, then stop the loop"
       ]
      },
      "end_state": {
       "must_observe": [
        "the command exits 1 and prints `PROMOTION REFUSED: ` followed by the candidate version id",
        "the output prints `handshake: FAIL DOOR_HTTP HTTP 500` and `candidate door: FAIL`",
        "`wrangler deployments status` still lists exactly the previous version id at `100%`",
        "`wrangler versions list` holds the candidate version id and no deployment holds it",
        "the MCP loop recorded at least 20 answers, each listing the same tool names as before, and 0 failed answers",
        "the share page answered `200` on every sample (context only: today the share pages do not depend on this Worker)"
       ],
       "must_not_observe": [
        "the candidate version id in any deployment",
        "a failed answer in the loop",
        "an exit code of 0"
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
   "description": "GIVEN A run-scoped ship Worker `hm-ship-<run>` deployed from this tree with `wrangler deploy --env preview --name hm-ship-<run>` so it carries the preview stack's real bindings, serving at 100% as the previous version; one read-only client issued by `holo clients issue s6-<run> --scopes archive:read --env preview`; a real MCP client ... WHEN run `node scripts/promote-archive.mjs --name <ship Worker> --env preview` with the real entry; read the deployments list after each stage; run `wrangler rollback <previous id>` and read deployments status THEN the output lists `10%`, `50%`, `100%` in that order, each followed by `candidate door: PASS`, then `PROMOTED <new version id>` and exit 0; deployments status lists the new version id at `100%`; after the rollback the previous id is at `100%`",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-06/promotion-gate.e2e.test.ts",
   "test_function": "SHIP-GOOD-PROMOTES-GRADUALLY",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t SHIP-GOOD-PROMOTES-GRADUALLY",
   "positive_example": "promoting the unmodified door prints `candidate door: PASS`, then `10%`, `50%` and `100%` each followed by `candidate door: PASS`, and `wrangler rollback <previous id>` puts the previous version back at 100%",
   "red_input": "a promotion script that only wraps `wrangler deploy` has no staged traffic and no gate",
   "test_tier": "e2e",
   "verification_service": "real Cloudflare Workers on the operator's account: a run-scoped ship Worker deployed from this tree with the preview stack's real D1, R2, Vectorize and AI bindings, real `wrangler versions upload` and `wrangler versions deploy`, the real DPRB-002 check `check:candidate-door` against each Version Preview URL, a client issued by the real `holo clients issue --env preview`, and a real MCP client over Streamable HTTP",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/archive-promotion-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real Cloudflare Workers on the operator's account: a run-scoped ship Worker deployed from this tree with the preview stack's real D1, R2, Vectorize and AI bindings, real `wrangler versions upload` and `wrangler versions deploy`, the real DPRB-002 check `check:candidate-door` against each Version Preview URL, a client issued by the real `holo clients issue --env preview`, and a real MCP client over Streamable HTTP",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the script deploys 100% at once, so the 10% and 50% splits never appear in the deployments list",
      "the gate is a no-op, so a good candidate is promoted without the check running",
      "rollback leaves the new version in the deployment, so the previous id is not at 100%"
     ],
     "red_input": "a promotion script that only wraps `wrangler deploy` has no staged traffic and no gate"
    },
    "evidence": {
     "forms": [
      "stdout",
      "api_response"
     ],
     "examples": [],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a good candidate passes the check and moves to full traffic in 10%, 50%, 100% steps with a check after each, and that one command reverses it",
     "examples": [
      "`wrangler versions deploy <new>@10 <previous>@90`",
      "`wrangler rollback <previous>`"
     ]
    },
    "cases": [
     {
      "start_ref": "shipped_good_door",
      "action": {
       "actor": "operator",
       "steps": [
        "run `node scripts/promote-archive.mjs --name <ship Worker> --env preview` with the real entry",
        "read the deployments list after each stage",
        "run `wrangler rollback <previous id>` and read deployments status"
       ]
      },
      "end_state": {
       "must_observe": [
        "the output lists `10%`, `50%`, `100%` in that order, each followed by `candidate door: PASS`, then `PROMOTED <new version id>` and exit 0",
        "deployments status lists the new version id at `100%`",
        "after the rollback the previous id is at `100%`"
       ],
       "must_not_observe": [
        "a version at 100% before the 10% and 50% stages were printed",
        "an exit code other than 0 for the good candidate"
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
   "description": "GIVEN A run-scoped ship Worker `hm-ship-<run>` deployed from this tree with `wrangler deploy --env preview --name hm-ship-<run>` so it carries the preview stack's real bindings, serving at 100% as the previous version; one read-only client issued by `holo clients issue s6-<run> --scopes archive:read --env preview`; a real MCP client ... WHEN issue a client with the real CLI and pass its key as `PROMOTE_KEY`; run the promotion; revoke that client with `holo clients revoke` as soon as the script prints `10%`; read the output, the exit code and deployments status THEN the output prints `10%: candidate door: FAIL` and then `ROLLED BACK to ` followed by the previous version id; the exit code is 1; deployments status lists the previous version id at `100%` and no split",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-06/promotion-gate.e2e.test.ts",
   "test_function": "SHIP-REGRESSION-ROLLS-BACK",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t SHIP-REGRESSION-ROLLS-BACK",
   "positive_example": "when the check's client is revoked right after the first traffic step, the script prints `ROLLED BACK to <previous id>` and exits 1, and deployments status lists the previous id at 100%",
   "red_input": "a regression found while traffic is splitting must not be left for a person to find",
   "test_tier": "e2e",
   "verification_service": "real Cloudflare Workers on the operator's account: a run-scoped ship Worker deployed from this tree with the preview stack's real D1, R2, Vectorize and AI bindings, real `wrangler versions upload` and `wrangler versions deploy`, the real DPRB-002 check `check:candidate-door` against each Version Preview URL, a client issued by the real `holo clients issue --env preview`, and a real MCP client over Streamable HTTP",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/archive-promotion-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real Cloudflare Workers on the operator's account: a run-scoped ship Worker deployed from this tree with the preview stack's real D1, R2, Vectorize and AI bindings, real `wrangler versions upload` and `wrangler versions deploy`, the real DPRB-002 check `check:candidate-door` against each Version Preview URL, a client issued by the real `holo clients issue --env preview`, and a real MCP client over Streamable HTTP",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "a failed check after a step is ignored, so the candidate stays at 10% and status lists two versions",
      "the rollback is printed but not run, so deployments status still lists the candidate",
      "the check key is never read, so a revoked key passes",
      "the step check is a no-op stub that always reports PASS"
     ],
     "red_input": "a regression found while traffic is splitting must not be left for a person to find"
    },
    "evidence": {
     "forms": [
      "stdout",
      "api_response"
     ],
     "examples": [],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a failed check after a traffic step triggers a real rollback and a non-zero exit",
     "examples": [
      "`wrangler rollback <previous>` run by the script after a failed check"
     ]
    },
    "cases": [
     {
      "start_ref": "shipped_good_door",
      "action": {
       "actor": "operator",
       "steps": [
        "issue a client with the real CLI and pass its key as `PROMOTE_KEY`",
        "run the promotion; revoke that client with `holo clients revoke` as soon as the script prints `10%`",
        "read the output, the exit code and deployments status"
       ]
      },
      "end_state": {
       "must_observe": [
        "the output prints `10%: candidate door: FAIL` and then `ROLLED BACK to ` followed by the previous version id",
        "the exit code is 1",
        "deployments status lists the previous version id at `100%` and no split"
       ],
       "must_not_observe": [
        "a candidate id still listed after the script exits",
        "an exit code of 0"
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
   "description": "the command exits 1 and prints `PROMOTION REFUSED: ` followed by the candidate version id.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t FLOW-ARCH05-broken-deploy-previous-serves",
   "positive_example": "promoting an upload with a blank `PUBLIC_DOCS_ORIGIN` exits 1 with `PROMOTION REFUSED`, and deployments status still lists only the previous version at 100%"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "the output prints `handshake: FAIL DOOR_HTTP HTTP 500` and `candidate door: FAIL`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t FLOW-ARCH05-broken-deploy-previous-serves",
   "positive_example": "promoting an upload with a blank `PUBLIC_DOCS_ORIGIN` exits 1 with `PROMOTION REFUSED`, and deployments status still lists only the previous version at 100%"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "`wrangler deployments status` still lists exactly the previous version id at `100%`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t FLOW-ARCH05-broken-deploy-previous-serves",
   "positive_example": "promoting an upload with a blank `PUBLIC_DOCS_ORIGIN` exits 1 with `PROMOTION REFUSED`, and deployments status still lists only the previous version at 100%"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "`wrangler versions list` holds the candidate version id and no deployment holds it.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t FLOW-ARCH05-broken-deploy-previous-serves",
   "positive_example": "promoting an upload with a blank `PUBLIC_DOCS_ORIGIN` exits 1 with `PROMOTION REFUSED`, and deployments status still lists only the previous version at 100%"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "the output lists `10%`, `50%`, `100%` in that order, each followed by `candidate door: PASS`, then `PROMOTED <new version id>` and exit 0.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t SHIP-GOOD-PROMOTES-GRADUALLY",
   "positive_example": "promoting the unmodified door prints `candidate door: PASS`, then `10%`, `50%` and `100%` each followed by `candidate door: PASS`, and `wrangler rollback <previous id>` puts the previous version back at 100%"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "deployments status lists the new version id at `100%`.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t SHIP-GOOD-PROMOTES-GRADUALLY",
   "positive_example": "promoting the unmodified door prints `candidate door: PASS`, then `10%`, `50%` and `100%` each followed by `candidate door: PASS`, and `wrangler rollback <previous id>` puts the previous version back at 100%"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "after the rollback the previous id is at `100%`.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t SHIP-GOOD-PROMOTES-GRADUALLY",
   "positive_example": "promoting the unmodified door prints `candidate door: PASS`, then `10%`, `50%` and `100%` each followed by `candidate door: PASS`, and `wrangler rollback <previous id>` puts the previous version back at 100%"
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "the output prints `10%: candidate door: FAIL` and then `ROLLED BACK to ` followed by the previous version id.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t SHIP-REGRESSION-ROLLS-BACK",
   "positive_example": "when the check's client is revoked right after the first traffic step, the script prints `ROLLED BACK to <previous id>` and exits 1, and deployments status lists the previous id at 100%"
  },
  {
   "id": "TC-9",
   "type": "test_criterion",
   "description": "the exit code is 1.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t SHIP-REGRESSION-ROLLS-BACK",
   "positive_example": "when the check's client is revoked right after the first traffic step, the script prints `ROLLED BACK to <previous id>` and exits 1, and deployments status lists the previous id at 100%"
  },
  {
   "id": "TC-10",
   "type": "test_criterion",
   "description": "deployments status lists the previous version id at `100%` and no split.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t SHIP-REGRESSION-ROLLS-BACK",
   "positive_example": "when the check's client is revoked right after the first traffic step, the script prints `ROLLED BACK to <previous id>` and exits 1, and deployments status lists the previous id at 100%"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/scripts/promote-archive.mjs (NEW)",
   "packages/archive/package.json (MODIFY)",
   "AGENTS.md (MODIFY)",
   "packages/archive/wrangler.jsonc (MODIFY)",
   "packages/archive/tests/sprint-06/promotion-gate.e2e.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/archive/src/** - the door's code; read as the pattern, never changed",
   "packages/archive/migrations/** and packages/archive/tests/harness/** - read and used as they are",
   "packages/archive/scripts/check-forward-only-migrations.mjs - SHIP-002's; this task imports from it",
   "packages/archive/scripts/candidate-door.ts - DPRB-002's; this task runs it as a command",
   "packages/monitor/**, packages/web/** and packages/platform/** - other tasks' code"
  ]
 },
 "exclusive_resources": [],
 "integration_obligations": [
  {
   "id": "IO-FLOW-ARCH05-broken-deploy-previous-serves",
   "owner_task_id": "SHIP-001",
   "flow_ref": "FLOW-ARCH05-broken-deploy-previous-serves",
   "phase": "post-integration",
   "mandatory": true,
   "completion_rule": "The obligation passes when the locked command for FLOW-ARCH05-broken-deploy-previous-serves exits 0 on the trunk, with `PROMOTION REFUSED`, the previous version still the only one at 100%, and 0 failed answers from the MCP loop.",
   "available_after": [
    "DPRB-001",
    "DPRB-002",
    "HUPD-001",
    "MON-003",
    "RDR-001",
    "RDR-002",
    "RDR-003",
    "SHIP-001"
   ],
   "required_by": [],
   "recheck_on": [],
   "recheck_paths": [
    "packages/archive/scripts/promote-archive.mjs",
    "packages/archive/scripts/candidate-door.ts",
    "packages/archive/tests/sprint-06/promotion-gate.e2e.test.ts"
   ],
   "build_identity": {
    "kind": "interpreted-source"
   },
   "verification_gates": [],
   "requirements": [],
   "owner_bindings": [
    {
     "owner_task_id": "SHIP-001",
     "flow_ref": "FLOW-ARCH05-broken-deploy-previous-serves",
     "command": "pnpm -C packages/archive exec vitest run tests/sprint-06/promotion-gate.e2e.test.ts -t FLOW-ARCH05-broken-deploy-previous-serves"
    }
   ]
  }
 ]
}
-->

## Handoff

```json
{
  "task": "SHIP-001",
  "commit_sha": "b0f0e4f50a167c1046d05103babdb75cddb8942a",
  "done": "Fixed the blocking finding F-SHIP-001-1 and the advisory F-SHIP-001-2 in packages/archive/tests/sprint-06/promotion-gate.e2e.test.ts. The AC-1 case now writes the flow's declared artifact `.tmp/sprint-07-ship-updates-without-readers-noticing-and-hear-about-trouble/e2e-evidence/FLOW-ARCH05-broken-deploy-previous-serves.json` (resolved from REPO_ROOT) from the observations it just made and before asserting them, following MON-003's `writeFlowArtifact` pattern: ship worker, previous and candidate version ids, promotion exit, refusal and check lines, deployments status, door answers/failures/edge retries and share statuses, with no key, address or message body. SHIP-GOOD-PROMOTES-GRADUALLY now asserts and observes `100%: worker door: PASS`. No assertion was weakened and no product behavior changed. Ran the locked run_flow command (exit 0, artifact_fresh=True, surface_ok=True, coldboot_ok=True, red_proof_ok=True, 1/1 flows PASS), AC-2 (exit 0, new assertion green), AC-3 (exit 0), plus biome, typecheck and fallow:boundaries (all exit 0). All three run-scoped Workers returned code 10007 and all three clients show a revoke date.",
  "deviations": [
    "The RED for AC-1 and the flow in this cycle is the reviewer's run_flow replay at ac2980b07 showing `artifact_fresh=False` (copied to implementer-cycle-6/red/run-flow-artifact-fresh-false.log), because the blocking defect is a gate-receipt defect rather than a product defect; the product-behavior RED for AC-1 remains the cycle-1 capture.",
    "The AC-2 and AC-3 RED files under implementer-cycle-6/red/ are copies of the cycle-1 captures, kept so every proof row names a file that exists in this cycle's evidence; they were not re-captured because this cycle's change cannot affect those cases' product behavior.",
    "AC-3 was re-run rather than cited from cycle 4, so its receipt is fresh at this commit even though the change cannot affect it.",
    "The run_flow receipt records `head: ac2980b07` and `dirty: true` because verification must happen before the commit; the reviewer's own run at 9e24d402 will record the new head and a clean tree."
  ],
  "concerns": [
    "The test's artifact record is immediately overwritten by run_flow's own evidence JSON at the same path, so the richer record the test writes is not what survives on disk. That is the established MON-003 pattern and what the gate reads, but it means the test's JSON is only observable through the `flow artifact` observation line.",
    "The artifact is written after the TC-1 to TC-4 assertions, so a failure in those assertions leaves no fresh artifact. That is correct for a RED run, but it means the artifact is not a partial record of a failed gate.",
    "`dirty: true` in this cycle's receipt is inherent to verifying before committing; it is not a claim that the tree was dirty at the commit."
  ],
  "findings": [
    "run_flow computes `artifact_fresh` from a before/after fingerprint of the flow's declared artifact, and that artifact path is the same file run_flow writes its own evidence to, so a flow whose test never touches that path can never be PASSed no matter how correct its behavior is.",
    "The script's `100%: worker door: PASS` line was already being printed into `promotion.stdout`; the AC-2 case simply never observed or asserted it, so the own-address check at 100% was unverified by the test."
  ],
  "scope_impact": [],
  "feedback": [
    "A flow whose declared artifact is also run_flow's evidence file makes the test's own record unobservable after the run; a separate artifact path per flow would let the test's record survive alongside the receipt."
  ]
}
```
