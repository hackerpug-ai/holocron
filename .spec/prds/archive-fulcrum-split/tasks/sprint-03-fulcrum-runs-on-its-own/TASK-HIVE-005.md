# HIVE-005 — Every model call a hive run makes goes to its host's own router by role and names the pool machine that served it

> Sprint: [`sprint-03-fulcrum-runs-on-its-own`](./SPRINT.md) · Wave: C
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 8 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Assignee: mastra-implementer
> Priority: P0
> Repo: holocron
> Repo Root: /Users/justinrich/Projects/holocron

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** Today a model call resolves its endpoint from `FLEET_URL`, then the manifest endpoint, then a `127.0.0.1:4545` default (`resolve-model.ts` 335-363), sends `FLEET_KEY` or `sk-none`, probes health with no key, and maps the manifest role to a model name (`divergent` → `implementer`, `convergent` → `reviewer`). On `inference1` 4545 is a different program (risk 26), and the keyed router answers the probe `401`. `telemetry.ts` 652-666 classifies the serving machine with a hard-coded `inference1`/`inference2` pattern (risk 32), and the retrieval query embedding runs under a random run id, so it is not attributed to the run.

**Why it matters.** UC-HIVE-01 AC-4: the hive's models come only from the host's pool, and every call names the machine that served it. Gate steps 3, 15 and 16 bind FLOW-HIVE01-models-from-pool-only; gate step 16 reads `served_by_ok=True`; HIVE-007's deliveries and status print `served_by`.

**Current.** HIVE-010 provides `readHiveRouter()`, `checkHiveRoles()` and `servedByFromApiBase()`; HIVE-001 adds `inference_telemetry.served_by`; HIVE-004 provides the private hive world and `holoHive()`. Nothing calls them on the model-call path yet.

**Desired.** In a process started with `HOLO_HIVE_HOME`, every model call goes by role to `127.0.0.1:<router port>` from the fleet document with the router key, a role the router does not serve fails by name, and every call's telemetry row carries the serving machine's name.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Detect hive mode only by `HOLO_HIVE_HOME` being set; in hive mode `resolveModel` takes the endpoint and key from `readHiveRouter()`, sends the role name itself as the model id, allows only `divergent`, `convergent` and `embed`, and never escapes to a cloud provider.
- MUST: Refuse a role the router does not serve, or any fourth role, with `FULCRUM_MODEL_GROUP_MISSING` naming the role, using `checkHiveRoles()` (cached for 60 s within the process); never substitute another role.
- MUST: Write `served_by` on every telemetry row of a hive-mode call: `servedByFromApiBase(x-litellm-model-api-base)`, or the string `unknown` when the header maps to no node; a response without that header fails the call, and a failed call's row keeps `served_by` null.
- MUST: Attribute the retrieval query embedding to the mission run: the retrieve stage passes `rrfHybridSearch` an `embed` override that calls `embed(text, mode, { runId: context.run.id })`, so every row of a run, the query embedding included, carries `run_id` = the mission run's id.
- NEVER: Name a machine, a model or a port in the hive-mode code path, or fall back to `FLEET_URL`, the manifest endpoint or `4545` in hive mode.
- NEVER: Put the router address or the key in an error message, a telemetry error text or any output.
- NEVER: Change device-mode behaviour: without `HOLO_HIVE_HOME` every path keeps its current endpoint, key, probe and classification until Sprint 17.
- NEVER: Leave the case-1 decoy running: its two process groups stop and their ports are checked closed before case 2 starts, and on every terminal path.
- STRICTLY: The role-only check walks the static and dynamic relative imports from `hive/main.ts`, `cli/commands/hive.ts` and every `cli/commands/hive-*.ts`, and fails on a machine name (`inference` plus a digit), a tailnet host (`.ts.net`), a router or model-server port (`:4545`, `:4546`, `:8003`) or a fleet model name (`qwen`, `devstral`, `muse-glimmer`, case-insensitive) in a string or regex literal. Its only exceptions are a list inside `check-role-only.ts` of exact (file, literal) pairs for device-only sites: `inference/telemetry.ts` (the accounting regexes in `assertModelRequestAccountingSnapshot`, used by device chat and the compat spike; the device FLEET_URL default in `configuredFleetEndpoint`; the device classifier `classifyModelInvocation`), `inference/embed.ts` (the device error-endpoint fallback), `inference/rerank.ts` (device failure endpoint), `mastra.ts` (the device Mastra instance's FLEET_URL default), `http/health.ts` (`DEFAULT_FLEET_ENDPOINT`), `compat/cells/agent.ts` (the compat spike's trusted router and mini regexes). A listed literal that no longer exists fails the check, so the list only shrinks.
- STRICTLY: Name the cases `FLOW-HIVE01-models-from-pool-only`, `HIVE-ROLE-MISSING` and `HIVE-NO-MACHINE-NAMES` at the start of their `it()` titles, and fail closed when `PLATFORM_IT` is not `1`; never skip.

## SPECIFICATION

**Objective:** Route every model call a hive run makes by role to its host's own keyed router, refuse a missing role by name, and record the pool machine that served each call.

**Success state:** `FLOW-HIVE01-models-from-pool-only` passes: with the laptop decoy serving and again after it stops, a run finishes, its telemetry holds `embed`, `divergent` and `convergent` rows each served by `inference1` or `inference2`, and `holo hive deliveries --json` lists `served_by` within `["inference1","inference2"]` for both runs; `HIVE-ROLE-MISSING` shows a router without `convergent` refusing with `FULCRUM_MODEL_GROUP_MISSING` naming `convergent`; `HIVE-NO-MACHINE-NAMES` prints `role-only: 0 findings` on the worktree and exits 1 naming the file when a graph module gains `inference2`.

## IMPLEMENTATION STEPS

1. In `resolve-model.ts`, add the hive branch at the top of the default path: when `process.env.HOLO_HIVE_HOME` is set, take `router = readHiveRouter()`, refuse a role outside `divergent`, `convergent`, `embed` or one `checkHiveRoles(router)` reports false with `FULCRUM_MODEL_GROUP_MISSING` (message `FULCRUM_MODEL_GROUP_MISSING: the hive's router serves no '<role>' model group`), and return a `ResolvedModel` with `endpoint` `http://127.0.0.1:<port>`, `litellmModelId` = the role, `provider` `fleet`, `allowEscape` false, and the manifest's embedding dimension and prefix policy for `embed`. Chat and embedding clients in hive mode send `headers: { authorization: router.authorization() }`.
2. In `telemetry.ts` `runFleetModelCall`: in hive mode, read `x-litellm-model-api-base` from the real response; a missing header throws `FULCRUM_ROUTER_NOT_FLEET`; write `served_by` = `servedByFromApiBase(header) ?? 'unknown'` into `recordInferenceTelemetry` (add the column to its insert), and set the hive-mode failure endpoint to the hive router instead of `configuredFleetEndpoint()`. Map an HTTP `507` from the router to `FULCRUM_MODEL_MEMORY_REFUSED` naming the role.
3. In `embed.ts`, in hive mode, use the hive router endpoint for the error path instead of the `FLEET_URL`/4545 fallback. In `mission/runtime.ts` (retrieve stage, the `rrfHybridSearch(db, sql, { query, limit })` call near line 907), pass `embed: (text, mode) => embed(text, mode, { runId: context.run.id })`.
4. Write `packages/platform/src/hive/check-role-only.ts`: walk the import graph from the roots, scan string, template and regex literals (comments excluded) with the forbidden patterns, apply the exact (file, literal) list, print `role-only: <n> findings` and one line per finding (`<file>:<line> <literal>`), exit 1 when n > 0 or an allowed literal is stale. Add `if (import.meta.main)`.
5. Write `packages/platform/tests/integration/hive/models-from-pool.test.ts` with the three cases. The flow case builds the decoy as its start state (symlinks to the parked weights in a temp folder, `~/.omlx/bin/omlx serve --model-dir <decoy> --host $(tailscale ip -4) --port 8003 --api-key <run-scoped key> --no-hf-cache` and `~/.local/bin/litellm --config <yaml: divergent, convergent, embed against that server> --host $(tailscale ip -4) --port 4545`, each in its own process group), runs a topic through `holoHive(['start'])` and `holoHive(['run', …])` on a private world from `openPrivateHive()`, reads that run's rows through `mission_runs.idempotency_key` = the local run id, stops the decoy and checks the three ports print `000`, runs a second topic, and reads `holoHive(['deliveries','--json'])`. `HIVE-ROLE-MISSING` starts a shadow router with `~/models/fleet/bin/fleet router shadow start --instance hive-<run> --config <copy without convergent> --format json --port 4597` on `inference1`, calls `runFleetModelCall({ role: 'convergent', prompt: 'x' })` in hive mode from the shipped release with `HIVE_FLEET_CONFIG` pointing at that copy, reads the call's row, and stops the shadow router. `HIVE-NO-MACHINE-NAMES` runs the check on the worktree and on a scratch copy of one graph module with `const x = 'inference2'` added.
6. Run the three cases and the lint, typecheck and boundaries gates, and keep their output.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **pool_hive_world** (cli): A private hive world on `inference1` built by the HIVE-004 harness: home `~/fulcrum-it/<run>` holding a release of the candidate tree, a private database `fulcrum_it_<run>` in the hive's Postgres cluster built only by the survivor migrations, the private launch job label `fulcrum-hive.<run>`, and a `hive.env` naming that database and the dead archive address `http://127.0.0.1:9/mcp`. Three sources and their passages were written into it through the reusable ingestion path (`writeDocumentCorpus`, run on the host from the shipped tree) with embeddings from the host router's embedding model group: a note on SQLite FTS5 bm25 ranking, one on pgvector HNSW recall, one on the Cloudflare D1 row-size limit.
  - 3 rows in `sources`
  - at least 3 embedded rows in `passages`
  - 0 rows in `hive_runs`
  - 0 rows in `hive_delivery_outbox`
  - no `documents`, `etl_stage` or `convex_id_map` table

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Every model call of a hive run goes by role to the host's router and names a pool machine, with the laptop serving and after it stops [PRIMARY]

**GIVEN** a private hive world on `inference1` with three ingested sources (`pool_hive_world`), and the laptop decoy model server and router serving on the Mac's tailnet address  
**WHEN** a topic runs through `holo hive run`, the decoy is stopped and its ports read `000`, a second topic runs, and `holo hive deliveries --json` is read  
**THEN** both runs finish; each run's telemetry holds `embed`, `divergent` and `convergent` rows, every `served_by` `inference1` or `inference2`; deliveries lists 2 runs with `served_by` inside `["inference1","inference2"]`; no `laptop`, `unknown` or `127.0.0.1:4545` anywhere

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `FLOW-HIVE01-models-from-pool-only` |
| Test file | `packages/platform/tests/integration/hive/models-from-pool.test.ts` |
| Test function | `FLOW-HIVE01-models-from-pool-only` |
| Tier | `e2e` |
| Verification service | real hive on `inference1` and the real keyed LiteLLM router whose pool is the two real nodes `inference1` and `inference2` serving `divergent`, `convergent`, `embed`; for case 1, a temporary real oMLX model server and LiteLLM router that the test starts on the operator Mac's tailnet address from parked weights, so a wrong route could reach the laptop; driven by the real `bin/holo` over real SSH |
| Surface policy | `.spec/e2e-policy/hive-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t "FLOW-HIVE01-models-from-pool-only"` |
| Positive example | with the laptop serving, `holo hive run 'What limits does SQLite FTS5 place on bm25 ranking?'` finishes and that run's `served_by` is `["inference1","inference2"]` or one of the two |
| RED input | today `holo hive run` answers `unknown command: hive`, and the device client resolves `127.0.0.1:4545`, which on `inference1` is the rogueone proxy |

SCENARIO_SUMMARY: Two real runs on the real host, one with a wrong route available on the laptop, read back as per-call telemetry rows and the operator's `deliveries` output.

The complete scenario lives in the REQUIREMENT-CONTRACT block at the end of this file.

### AC-2 — A role the pool does not serve fails by name, with no other role filling in

**GIVEN** a real shadow router on `inference1` started from a copy of the fleet document whose pool serves no `convergent` (`pool_hive_world`)  
**WHEN** the hive-mode client asks for `convergent` with `HIVE_FLEET_CONFIG` pointing at that copy  
**THEN** the call throws `FULCRUM_MODEL_GROUP_MISSING` naming `convergent`, exactly 1 telemetry row records role `convergent` with status `error`, and no row names `divergent` or the router address

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/hive/models-from-pool.test.ts` |
| Test function | `HIVE-ROLE-MISSING` |
| Tier | `e2e` |
| Verification service | real `inference1`: a real shadow LiteLLM router started by `~/models/fleet/bin/fleet router shadow start` from a fleet config whose pool serves no `convergent`, and the hive's real model client in hive mode, run on the host from a release shipped by `scripts/hive-release.sh` |
| Surface policy | `.spec/e2e-policy/hive-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t "HIVE-ROLE-MISSING"` |
| Positive example | against a shadow router with no `convergent`, the hive-mode client asked for `convergent` throws `FULCRUM_MODEL_GROUP_MISSING` naming `convergent`, and the call is never re-sent under another role |
| RED input | today the manifest maps `convergent` to model `reviewer`, so a router without `convergent` still answers through another model |

SCENARIO_SUMMARY: The real hive-mode client meets a real router without the role and refuses by name.

The complete scenario lives in the REQUIREMENT-CONTRACT block at the end of this file.

### AC-3 — No machine name, model name or router port is written into code the hive loads

**GIVEN** the worktree and the hive's real import graph (`pool_hive_world`)  
**WHEN** `bun packages/platform/src/hive/check-role-only.ts` runs on the worktree, then on a scratch copy of a graph module with `const x = 'inference2'` added  
**THEN** the first run prints `role-only: 0 findings` and exits 0; the second exits 1 naming that file and `inference2`

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/hive/models-from-pool.test.ts` |
| Test function | `HIVE-NO-MACHINE-NAMES` |
| Tier | `e2e` |
| Verification service | the real repository source tree and the hive's real import graph scanned by the real build check |
| Surface policy | `.spec/e2e-policy/hive-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t "HIVE-NO-MACHINE-NAMES"` |
| Positive example | the build check exits 0 on the import graphs rooted at `packages/platform/src/hive/main.ts`, `packages/platform/src/cli/commands/hive.ts` and every `hive-*.ts` beside it, and exits 1 naming the file when a module in that graph gains `inference2` |
| RED input | today `inference/telemetry.ts` holds the literals `inference1`, `inference2` and `:4545`, so the check exits 1 on the hive module graph |

SCENARIO_SUMMARY: The real check walks the hive's real import graph and catches a planted machine name.

The complete scenario lives in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify | Positive example |
|---|---|---|---|---|---|
| TC-1 | Every telemetry row of a finished hive run has `served_by` `inference1` or `inference2` while the laptop decoy is serving. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t "FLOW-HIVE01-models-from-pool-only"` | the first run's rows show `embed`, `divergent`, `convergent` with `served_by` `inference2`, `inference1`, `inference2` |
| TC-2 | `holo hive deliveries --json` lists `served_by` inside `["inference1","inference2"]` for each of the 2 runs. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t "FLOW-HIVE01-models-from-pool-only"` | both entries read `"served_by": ["inference1", "inference2"]` |
| TC-3 | A hive-mode call for `convergent` throws `FULCRUM_MODEL_GROUP_MISSING` naming `convergent` when the router serves no `convergent` group. | AC-2 | error_handling | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t "HIVE-ROLE-MISSING"` | `FULCRUM_MODEL_GROUP_MISSING: the hive's router serves no 'convergent' model group` |
| TC-4 | The role-only check prints `role-only: 0 findings` and exits 0 on the worktree. | AC-3 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t "HIVE-NO-MACHINE-NAMES"` | `bun packages/platform/src/hive/check-role-only.ts` prints `role-only: 0 findings` |
| TC-5 | The role-only check exits 1 naming the file when a module in the hive's graph gains the literal `inference2`. | AC-3 | error_handling | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t "HIVE-NO-MACHINE-NAMES"` | `packages/platform/src/hive/jobs.ts:3 'inference2'` and exit `1` |

## READING LIST (canonical pattern first)

- `packages/platform/src/inference/resolve-model.ts` :137-178 - the health probe sends no key, so the keyed router looks down (risk 26)
- `packages/platform/src/inference/resolve-model.ts` :221-250 - chat models take `FLEET_KEY` or `sk-none`
- `packages/platform/src/inference/resolve-model.ts` :335-363 - FLEET_URL, then the manifest endpoint, then the 4545 default: the hive path keeps none of these
- `packages/platform/src/inference/telemetry.ts` :613-666 - header parse, the 4545 default and the hard-coded inference1/inference2 classifier (risk 32)
- `packages/platform/src/inference/telemetry.ts` :909-1010 - runFleetModelCall, the one instrumented client every chat and embedding call goes through
- `packages/platform/src/inference/embed.ts` :88-128 - the query embedding runs under a random run id and falls back to a 4545 string
- `packages/platform/fleet/manifest.json` :1-120 - role to model mapping (divergent→implementer, convergent→reviewer) the hive must not use
- `packages/platform/src/mission/runtime.ts` :579-613 - the plan stage's fleet probe uses probeRoleHealth
- `packages/platform/src/mission/templates/evidence-research.ts` :43-121 - the run's roles: plan and assay divergent, challenge convergent, retrieve embed
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md` :37-87 - Router, Pool, Source of truth, Machine names
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/08-technical-risks.md` :20-23 - risks 24, 26, 32
- `.spec/scenarios/UC-HIVE-01/FLOW-HIVE01-models-from-pool-only.scenario.md` :1-15 - the locked flow

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/inference/resolve-model.ts (MODIFY)
- packages/platform/src/inference/telemetry.ts (MODIFY)
- packages/platform/src/inference/embed.ts (MODIFY)
- packages/platform/src/hive/check-role-only.ts (NEW)
- packages/platform/tests/integration/hive/models-from-pool.test.ts (NEW)
- packages/platform/src/mission/runtime.ts (MODIFY)

**WRITE-PROHIBITED**

- packages/platform/src/hive/fleet-router.ts - HIVE-010's module is consumed, not edited
- packages/platform/src/http/** - device code stays as it is
- packages/platform/src/compat/**
- packages/archive/**
- packages/web/**

**SUPERSEDES**

- none

**EXCLUSIVE RESOURCES**

- `laptop-fleet:operator-mac`
- `fleet-load:inference1`
- `fleet-load:inference2`

## CAPABILITY CHAIN

- **touches**: CAP-HOST-01
- **provide**: a hive routing mode: in a process started with `HOLO_HIVE_HOME`, `resolveModel` reads the router port and `master_key_env` through `readHiveRouter()`, dials `127.0.0.1:<port>` with it, sends the role name as the model, allows only `divergent`, `convergent`, `embed`, and never escapes to a cloud provider
- **provide**: a run-level refusal: a role the router does not serve stops the run with `FULCRUM_MODEL_GROUP_MISSING` naming that role; no other role fills in
- **provide**: `inference_telemetry.served_by` written on every call made inside a hive run, under that run's local run id; an `x-litellm-model-api-base` that maps to no fleet node is recorded as the string `unknown` (never dropped, never the raw address), and a response with no such header fails the call
- **provide**: `packages/platform/src/hive/check-role-only.ts`: the build check over the hive's import graph
- **consume**: `readHiveRouter()`, `checkHiveRoles()`, `servedByFromApiBase()` (HIVE-010)
- **consume**: `inference_telemetry.served_by` column (HIVE-001)
- **consume**: the router serving `divergent`, `convergent`, `embed` from `inference1` and `inference2` (models repo, python-planner role work)
- **consume**: the router's boot-time launch job (models repo, local-first-daemon-planner work)
- **consume**: parked weights on the operator Mac (`~/llm-weights-parking`), used only as the case-1 decoy and never as a fleet server
- **boundary_contract**: Holocron code the hive loads names roles only: no machine name, model name or router port (the check in HIVE-NO-MACHINE-NAMES)
- **boundary_contract**: failure wording names the role, never a router address
- **boundary_contract**: the device's own process keeps its current FLEET_URL path unchanged until Sprint 17
- **boundary_contract**: an HTTP `507` from the router (an oMLX model server refusing for memory) fails the call as `FULCRUM_MODEL_MEMORY_REFUSED` naming the role, never a silent wait or retry; no test can force a `507` on demand, so this mapping has no machine proof in this sprint (promotion_notes)
- **boundary_contract**: the case-1 decoy lives only for that case: a run-scoped API key, bound to the Mac's tailnet address, both process groups stopped and their ports checked closed before case 2; security-reviewer rules on the tailnet exposure

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Router, Pool, Source of truth, Machine names)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/08-technical-risks.md (risks 24, 26, 32)
- HIVE-010 task file (`readHiveRouter`, `checkHiveRoles`, `servedByFromApiBase`)
- ~/Projects/brain/.rosetta/docs/mastra/README.md

**Interaction notes**

- ORDER: the check (it fails RED on today's graph), the hive branch in `resolveModel`, `served_by` in `runFleetModelCall`, the retrieve-stage run id, then the three cases.
- RED: before the task, `holo hive run` answers `unknown command: hive`, and the check does not exist. Save both under `.tmp/HIVE-005/cycle-1/red/`.
- A run's rows are found through `mission_runs.idempotency_key` = the local run id (HIVE-006 starts each mission with that key); `inference_telemetry.run_id` is the mission run's id.
- Fusion repair: the decoy binds the Mac's tailnet address, not `0.0.0.0`, and oMLX carries a run-scoped key, so a misrouted call reaches the laptop and fails the case without leaving a keyless model server open. security-reviewer rules on the tailnet exposure.
- No test can force an HTTP `507` on demand; the `FULCRUM_MODEL_MEMORY_REFUSED` mapping has no machine proof in this sprint and is read in review.

**Pattern:**

```ts
// resolve-model.ts — the hive branch, before the device path
if (process.env.HOLO_HIVE_HOME) {
  const router = readHiveRouter();
  const roles = await cachedHiveRoles(router); // checkHiveRoles(), 60 s cache
  if (!HIVE_ROLES.includes(role) || !roles[role]) throw new RoleUnavailableError(role, 'hive-router', 'fail-closed', `FULCRUM_MODEL_GROUP_MISSING: the hive's router serves no '${role}' model group`);
  const endpoint = `http://127.0.0.1:${router.port}`;
  return { role, endpoint, baseURL: toOpenAiCompatibleBaseURL(endpoint), litellmModelId: role, provider: 'fleet', allowEscape: false, healthy: true, ...manifestShape(role) };
}
```

**Pattern source:** packages/platform/src/inference/resolve-model.ts:335-420 (the device path the hive branch sits in front of)

**Anti-pattern:** Keeping the 4545 default in hive mode; mapping `convergent` to `reviewer` by model name; hard-coding `inference1` as `served_by`; dropping a row when the header is missing; a decoy bound to 0.0.0.0 with no key; an allowlist entry that names a whole file instead of one literal.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing case FIRST and capture RED under `.tmp/HIVE-005/cycle-1/red/`, then implement until GREEN. The flow case needs `holo hive start` and `holo hive run` (HIVE-008, HIVE-006, HIVE-007) and ROLE-001's router groups at run time; until they land, report the flow AC deferred to its integration obligation and prove AC-2 and AC-3. The decoy and the shadow router are real processes on real machines: start them in their own process groups, stop them in `afterAll`, and check their ports closed.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t "FLOW-HIVE01-models-from-pool-only"` | exit 0: both runs finish, every row's `served_by` is `inference1` or `inference2`, and deliveries lists both runs with no `laptop` | with the laptop serving, `holo hive run 'What limits does SQLite FTS5 place on bm25 ranking?'` finishes and that run's `served_by` is `["inference1","inference2"]` or one of the two |
| AC-2 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t "HIVE-ROLE-MISSING"` | exit 0: `FULCRUM_MODEL_GROUP_MISSING` naming `convergent`, 1 error row for role `convergent` | against a shadow router with no `convergent`, the hive-mode client asked for `convergent` throws `FULCRUM_MODEL_GROUP_MISSING` naming `convergent`, and the call is never re-sent under another role |
| AC-3 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t "HIVE-NO-MACHINE-NAMES"` | exit 0: `role-only: 0 findings` on the worktree, exit 1 naming the scratch file | the build check exits 0 on the import graphs rooted at `packages/platform/src/hive/main.ts`, `packages/platform/src/cli/commands/hive.ts` and every `hive-*.ts` beside it, and exits 1 naming the file when a module in that graph gains `inference2` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/inference/resolve-model.ts packages/platform/src/inference/telemetry.ts packages/platform/src/inference/embed.ts packages/platform/src/mission/runtime.ts packages/platform/src/hive/check-role-only.ts packages/platform/tests/integration/hive/models-from-pool.test.ts` | exit 0 | a clean run on the files this task wrote exits 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 | a clean run on the files this task wrote exits 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a clean run on the files this task wrote exits 0 |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: Routing every model call of a Mastra hive run by role to the host's keyed router and attributing each call to its serving machine is the hive's model wiring; the mastra implementer owns `resolveModel` and `runFleetModelCall` for the hive.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/HIVE-005/cycle-N/`
- each run's telemetry rows with `served_by` and the deliveries output
- the decoy's start and stop lines and the three `000` port reads
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- hive mode is selected only by `HOLO_HIVE_HOME`; device mode is byte-identical in behaviour
- the role name is sent as the model id, the key travels in a header, and no address or key reaches an error or output
- every hive-mode row carries `served_by`, the retrieval embedding included, and a missing header fails the call
- the check walks the import graph and its exception list holds only exact device-only literals
- the decoy and shadow router are stopped on every path
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** HIVE-001 (the `inference_telemetry.served_by` column every call writes), HIVE-004 (the private hive world module its test imports), HIVE-010 (the router port, key and serving-machine mapping its hive routing calls)
- **Blocks:** none

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md
- ~/Projects/brain/.rosetta/docs/mastra/README.md

## NOTES

- FLAGGED WRITE PATH: `packages/platform/src/mission/runtime.ts (MODIFY)`, one line in the retrieve stage. The query embedding is made by `rrfHybridSearch` with no run id, so `embed()` gives it a random one; without passing the run id through rrf's existing `embed` override, the flow's negative control (the run has no `embed` row) cannot be met inside the record's files.
- SCOPE NOTE on HIVE-NO-MACHINE-NAMES: the hive's import graph runs through the mission runtime and reaches about 220 modules, including device-only code with machine names and the 4545 default (the exact sites are in CRITICAL CONSTRAINTS). Removing them would change the device chat's trust checks, which the record's boundary keeps until Sprint 17. The check therefore lists those exact literals as device-only exceptions and fails on any new one and on any stale entry. The hive-mode path itself is role-only.
- FUSION: the hive reads `~/.fleet/config.json`, the document FLEET-001's router job renders from; ROLE-001 keeps it at one digest with `fleet.inference1.json`.
- OPEN owner questions this task waits on: the window for interrupting the machines (the decoy's 30 minutes on the Mac, and load on both minis).

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "HIVE-005", "repo": "holocron", "tdd_mode": "red_first", "verification_policy": {"requires_tests": true, "requires_red_evidence": true, "requires_seeded_evidence": true}, "fixtures": {"pool_hive_world": {"description": "A private hive world on `inference1` built by the HIVE-004 harness: home `~/fulcrum-it/<run>` holding a release of the candidate tree, a private database `fulcrum_it_<run>` in the hive's Postgres cluster built only by the survivor migrations, the private launch job label `fulcrum-hive.<run>`, and a `hive.env` naming that database and the dead archive address `http://127.0.0.1:9/mcp`. Three sources and their passages were written into it through the reusable ingestion path (`writeDocumentCorpus`, run on the host from the shipped tree) with embeddings from the host router's embedding model group: a note on SQLite FTS5 bm25 ranking, one on pgvector HNSW recall, one on the Cloudflare D1 row-size limit.", "seed_method": "cli", "records": ["3 rows in `sources`", "at least 3 embedded rows in `passages`", "0 rows in `hive_runs`", "0 rows in `hive_delivery_outbox`", "no `documents`, `etl_stage` or `convex_id_map` table"]}}, "guardrails": {"write_allowed": ["packages/platform/src/inference/resolve-model.ts (MODIFY)", "packages/platform/src/inference/telemetry.ts (MODIFY)", "packages/platform/src/inference/embed.ts (MODIFY)", "packages/platform/src/hive/check-role-only.ts (NEW)", "packages/platform/tests/integration/hive/models-from-pool.test.ts (NEW)", "packages/platform/src/mission/runtime.ts (MODIFY)"], "write_prohibited": ["packages/platform/src/hive/fleet-router.ts - HIVE-010's module is consumed, not edited", "packages/platform/src/http/** - device code stays as it is", "packages/platform/src/compat/**", "packages/archive/**", "packages/web/**"]}, "exclusive_resources": ["laptop-fleet:operator-mac", "fleet-load:inference1", "fleet-load:inference2"], "verification_gates": [{"gate": "AC-1", "phase": "task", "owner_task_id": "HIVE-005", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t \"FLOW-HIVE01-models-from-pool-only\"", "expected": "exit 0: both runs finish, every row's `served_by` is `inference1` or `inference2`, and deliveries lists both runs with no `laptop`", "positive_example": "with the laptop serving, `holo hive run 'What limits does SQLite FTS5 place on bm25 ranking?'` finishes and that run's `served_by` is `[\"inference1\",\"inference2\"]` or one of the two"}, {"gate": "AC-2", "phase": "task", "owner_task_id": "HIVE-005", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t \"HIVE-ROLE-MISSING\"", "expected": "exit 0: `FULCRUM_MODEL_GROUP_MISSING` naming `convergent`, 1 error row for role `convergent`", "positive_example": "against a shadow router with no `convergent`, the hive-mode client asked for `convergent` throws `FULCRUM_MODEL_GROUP_MISSING` naming `convergent`, and the call is never re-sent under another role"}, {"gate": "AC-3", "phase": "task", "owner_task_id": "HIVE-005", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t \"HIVE-NO-MACHINE-NAMES\"", "expected": "exit 0: `role-only: 0 findings` on the worktree, exit 1 naming the scratch file", "positive_example": "the build check exits 0 on the import graphs rooted at `packages/platform/src/hive/main.ts`, `packages/platform/src/cli/commands/hive.ts` and every `hive-*.ts` beside it, and exits 1 naming the file when a module in that graph gains `inference2`"}, {"gate": "lint (root)", "phase": "task", "owner_task_id": "HIVE-005", "command": "pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/inference/resolve-model.ts packages/platform/src/inference/telemetry.ts packages/platform/src/inference/embed.ts packages/platform/src/mission/runtime.ts packages/platform/src/hive/check-role-only.ts packages/platform/tests/integration/hive/models-from-pool.test.ts", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "typecheck (root)", "phase": "task", "owner_task_id": "HIVE-005", "command": "pnpm typecheck", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "boundaries (root)", "phase": "task", "owner_task_id": "HIVE-005", "command": "pnpm fallow:boundaries", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}], "integration_obligations": [{"id": "IO-FLOW-HIVE01-models-from-pool-only", "owner_task_id": "HIVE-005", "flow_ref": "FLOW-HIVE01-models-from-pool-only", "phase": "post-integration", "mandatory": true, "completion_rule": "Passes when `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t \"FLOW-HIVE01-models-from-pool-only\"` exits 0 on the trunk, with both runs finished and every `served_by` inside `[\"inference1\",\"inference2\"]`.", "available_after": ["holocron:DLV-001", "holocron:HIVE-005", "holocron:HIVE-006", "holocron:HIVE-007", "holocron:HIVE-008", "models:ROLE-001"], "required_by": [], "recheck_on": [], "recheck_paths": ["packages/platform/src/inference/resolve-model.ts", "packages/platform/src/inference/telemetry.ts", "packages/platform/src/inference/embed.ts", "packages/platform/src/hive/fleet-router.ts", "packages/platform/tests/integration/hive/models-from-pool.test.ts"], "build_identity": {"kind": "interpreted-source"}, "verification_gates": [], "requirements": [], "owner_bindings": [{"owner_task_id": "HIVE-005", "flow_ref": "FLOW-HIVE01-models-from-pool-only", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t \"FLOW-HIVE01-models-from-pool-only\""}]}], "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN a private hive world on `inference1` with three ingested sources (`pool_hive_world`), and the laptop decoy model server and router serving on the Mac's tailnet address WHEN a topic runs through `holo hive run`, the decoy is stopped and its ports read `000`, a second topic runs, and `holo hive deliveries --json` is read THEN both runs finish; each run's telemetry holds `embed`, `divergent` and `convergent` rows, every `served_by` `inference1` or `inference2`; deliveries lists 2 runs with `served_by` inside `[\"inference1\",\"inference2\"]`; no `laptop`, `unknown` or `127.0.0.1:4545` anywhere", "flow_ref": "FLOW-HIVE01-models-from-pool-only", "test_file": "packages/platform/tests/integration/hive/models-from-pool.test.ts", "test_function": "FLOW-HIVE01-models-from-pool-only", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t \"FLOW-HIVE01-models-from-pool-only\"", "positive_example": "with the laptop serving, `holo hive run 'What limits does SQLite FTS5 place on bm25 ranking?'` finishes and that run's `served_by` is `[\"inference1\",\"inference2\"]` or one of the two", "red_input": "today `holo hive run` answers `unknown command: hive`, and the device client resolves `127.0.0.1:4545`, which on `inference1` is the rogueone proxy", "test_tier": "e2e", "verification_service": "real hive on `inference1` and the real keyed LiteLLM router whose pool is the two real nodes `inference1` and `inference2` serving `divergent`, `convergent`, `embed`; for case 1, a temporary real oMLX model server and LiteLLM router that the test starts on the operator Mac's tailnet address from parked weights, so a wrong route could reach the laptop; driven by the real `bin/holo` over real SSH", "surface_policy": ".spec/e2e-policy/hive-surface.json", "scenario": {"tier": "visible", "test_tier": "e2e", "verification_service": "real hive on `inference1` and the real keyed LiteLLM router whose pool is the two real nodes `inference1` and `inference2` serving `divergent`, `convergent`, `embed`; for case 1, a temporary real oMLX model server and LiteLLM router that the test starts on the operator Mac's tailnet address from parked weights, so a wrong route could reach the laptop; driven by the real `bin/holo` over real SSH", "topology": "multi-node", "negative_control": {"would_fail_if": ["the client keeps the `127.0.0.1:4545` default, so on `inference1` the role check meets the rogueone proxy and the run fails", "the health probe and the calls send no key, so the keyed router answers `401` and no run finishes", "`served_by` is hard-coded to `inference1`, so a call that `inference2` served is misnamed and the per-call rows disagree with the header", "a missing `x-litellm-model-api-base` header is recorded as a pool machine instead of failing the call", "the retrieval embedding runs outside the run's scope, so its row carries a random run id and the run has no `embed` row", "the router call is a stub with a canned answer, so 0 `inference_telemetry` rows exist for the run", "the client still knows the Mac's old tailnet model server, so in case 1 a call goes to the decoy and names `laptop`, or fails at its key"]}, "evidence": {"forms": ["stdout", "db_query"], "examples": [], "required_capture": true}, "build_proof": {"range": "anything that proves every model call of a hive run reaches the host's own router by role with its key and records, per call, the machine named by the router's response header", "examples": ["a hive routing mode in `resolveModel` reading the port and key from the fleet document", "per-call `served_by` written with each `inference_telemetry` row"]}, "cases": [{"start_ref": "pool_hive_world", "action": {"actor": "cli_user", "steps": ["the test builds the laptop decoy as its start state: in a temp folder (never `~/models`), symlinks `Qwen3.8-27B-8bit` -> `~/llm-weights-parking/lmstudio-community/Qwen3.8-27B-MLX-8bit` and `Muse-Glimmer-30B-4bit` -> `~/llm-weights-parking/mlx-community/Qwen3.8-27B-4bit`, plus a copy of inference1's `Qwen3-Embedding-0.6B-4bit-DWQ`", "it starts `~/.omlx/bin/omlx serve --model-dir <decoy folder> --host $(tailscale ip -4) --port 8003 --api-key <run-scoped key> --no-hf-cache` and `~/.local/bin/litellm --config <yaml naming divergent, convergent and embed against that server> --host $(tailscale ip -4) --port 4545`; with the key, `curl -s -o /dev/null -w '%{http_code}' http://laptop.tail011a51.ts.net:8003/v1/models` prints `200`", "`holoHive(['run','What limits does SQLite FTS5 place on bm25 ranking?'])`", "`holoHive(['deliveries','--json'])` and the run's `inference_telemetry` rows read over SSH"]}, "end_state": {"must_observe": ["the run prints `\"status\":\"finished\"`", "the run's telemetry holds rows for roles `embed`, `divergent` and `convergent`, at least 3 rows, every one with `served_by` `inference1` or `inference2`", "that run's `served_by` in deliveries is non-empty and a subset of `[\"inference1\",\"inference2\"]`"], "must_not_observe": ["`laptop` in any `served_by`", "`holocron` in any `served_by`", "`unknown` in any `served_by`", "a row with a null `served_by` and status `success`", "`127.0.0.1:4545` in any output", "an empty `served_by` list"]}}, {"start_ref": "pool_hive_world", "action": {"actor": "cli_user", "steps": ["the test stops both decoy process groups; `curl -s -o /dev/null -m 3 -w '%{http_code}'` to `127.0.0.1:8003`, `127.0.0.1:4545` and `laptop.tail011a51.ts.net:8003` each prints `000`", "`holoHive(['run','How does pgvector HNSW trade recall for speed?'])`", "`holoHive(['deliveries','--json'])` and that run's telemetry rows"]}, "end_state": {"must_observe": ["the run prints `\"status\":\"finished\"`", "rows for `embed`, `divergent` and `convergent`, each with `served_by` `inference1` or `inference2`", "deliveries lists 2 runs, each with a non-empty `served_by` inside `[\"inference1\",\"inference2\"]`"], "must_not_observe": ["`FULCRUM_MODEL_GROUP_MISSING`", "`laptop` in any `served_by`", "0 telemetry rows for the run"]}}]}, "maps_to_ac": null}, {"id": "AC-2", "type": "acceptance_criterion", "primary": false, "description": "GIVEN a real shadow router on `inference1` started from a copy of the fleet document whose pool serves no `convergent` (`pool_hive_world`) WHEN the hive-mode client asks for `convergent` with `HIVE_FLEET_CONFIG` pointing at that copy THEN the call throws `FULCRUM_MODEL_GROUP_MISSING` naming `convergent`, exactly 1 telemetry row records role `convergent` with status `error`, and no row names `divergent` or the router address", "flow_ref": null, "test_file": "packages/platform/tests/integration/hive/models-from-pool.test.ts", "test_function": "HIVE-ROLE-MISSING", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t \"HIVE-ROLE-MISSING\"", "positive_example": "against a shadow router with no `convergent`, the hive-mode client asked for `convergent` throws `FULCRUM_MODEL_GROUP_MISSING` naming `convergent`, and the call is never re-sent under another role", "red_input": "today the manifest maps `convergent` to model `reviewer`, so a router without `convergent` still answers through another model", "test_tier": "e2e", "verification_service": "real `inference1`: a real shadow LiteLLM router started by `~/models/fleet/bin/fleet router shadow start` from a fleet config whose pool serves no `convergent`, and the hive's real model client in hive mode, run on the host from a release shipped by `scripts/hive-release.sh`", "surface_policy": ".spec/e2e-policy/hive-surface.json", "scenario": {"tier": "visible", "test_tier": "e2e", "verification_service": "real `inference1`: a real shadow LiteLLM router started by `~/models/fleet/bin/fleet router shadow start` from a fleet config whose pool serves no `convergent`, and the hive's real model client in hive mode, run on the host from a release shipped by `scripts/hive-release.sh`", "topology": "single-node", "negative_control": {"would_fail_if": ["the client substitutes `divergent` for the missing `convergent`, so the call succeeds", "the error names the router address instead of the role", "the role check is removed, so the missing group surfaces only as a router `400` with no named failure", "the client is a stub that returns a canned answer, so no telemetry row exists"]}, "evidence": {"forms": ["stdout", "db_query"], "examples": [], "required_capture": true}, "build_proof": {"range": "anything that proves a role the pool does not serve fails loudly by name in the hive's model client, with no other role filling in", "examples": []}, "cases": [{"start_ref": "pool_hive_world", "action": {"actor": "cli_user", "steps": ["on `inference1` run `~/models/fleet/bin/fleet router shadow start --instance hive-<run> --config <copy of ~/.fleet/config.json whose servers drop convergent> --format json --port 4597`", "on the host, from the shipped release, call `runFleetModelCall({ role: 'convergent', prompt: 'x' })` in hive mode with `HIVE_FLEET_CONFIG=<that copy, router port 4597>`", "read that call's `inference_telemetry` rows; stop the shadow router"]}, "end_state": {"must_observe": ["the call throws `FULCRUM_MODEL_GROUP_MISSING` and the message names `convergent`", "exactly `1` telemetry row for the call, with role `convergent`, status `error` and error code `FULCRUM_MODEL_GROUP_MISSING`"], "must_not_observe": ["`127.0.0.1:4597` in the error", "a telemetry row with status `success`", "a row with role `divergent`", "no error code"]}}]}, "maps_to_ac": null}, {"id": "AC-3", "type": "acceptance_criterion", "primary": false, "description": "GIVEN the worktree and the hive's real import graph (`pool_hive_world`) WHEN `bun packages/platform/src/hive/check-role-only.ts` runs on the worktree, then on a scratch copy of a graph module with `const x = 'inference2'` added THEN the first run prints `role-only: 0 findings` and exits 0; the second exits 1 naming that file and `inference2`", "flow_ref": null, "test_file": "packages/platform/tests/integration/hive/models-from-pool.test.ts", "test_function": "HIVE-NO-MACHINE-NAMES", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t \"HIVE-NO-MACHINE-NAMES\"", "positive_example": "the build check exits 0 on the import graphs rooted at `packages/platform/src/hive/main.ts`, `packages/platform/src/cli/commands/hive.ts` and every `hive-*.ts` beside it, and exits 1 naming the file when a module in that graph gains `inference2`", "red_input": "today `inference/telemetry.ts` holds the literals `inference1`, `inference2` and `:4545`, so the check exits 1 on the hive module graph", "test_tier": "e2e", "verification_service": "the real repository source tree and the hive's real import graph scanned by the real build check", "surface_policy": ".spec/e2e-policy/hive-surface.json", "scenario": {"tier": "visible", "test_tier": "e2e", "verification_service": "the real repository source tree and the hive's real import graph scanned by the real build check", "topology": "single-node", "negative_control": {"would_fail_if": ["the check scans a fixed file list instead of the import graph, so a new module that names `inference1` passes", "the check ignores string literals, so `'http://127.0.0.1:4545'` passes", "the check is a no-op that always exits 0, so the scratch copy passes"]}, "evidence": {"forms": ["stdout", "db_query"], "examples": [], "required_capture": true}, "build_proof": {"range": "anything that proves no machine name, model name or router port is written into code the hive loads", "examples": []}, "cases": [{"start_ref": "pool_hive_world", "action": {"actor": "cli_user", "steps": ["run `bun packages/platform/src/hive/check-role-only.ts` on the worktree; its roots are `hive/main.ts`, `cli/commands/hive.ts` and every `cli/commands/hive-*.ts`", "add `const x = 'inference2'` to a scratch copy of a module inside the hive's import graph and rerun on that copy"]}, "end_state": {"must_observe": ["first run prints `role-only: 0 findings` and exits `0`", "second run exits `1` naming that file and `inference2`"], "must_not_observe": ["exit `0` on the scratch copy", "`0 findings` on the scratch copy"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "Every telemetry row of a finished hive run has `served_by` `inference1` or `inference2` while the laptop decoy is serving.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t \"FLOW-HIVE01-models-from-pool-only\"", "positive_example": "the first run's rows show `embed`, `divergent`, `convergent` with `served_by` `inference2`, `inference1`, `inference2`"}, {"id": "TC-2", "type": "test_criterion", "description": "`holo hive deliveries --json` lists `served_by` inside `[\"inference1\",\"inference2\"]` for each of the 2 runs.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t \"FLOW-HIVE01-models-from-pool-only\"", "positive_example": "both entries read `\"served_by\": [\"inference1\", \"inference2\"]`"}, {"id": "TC-3", "type": "test_criterion", "description": "A hive-mode call for `convergent` throws `FULCRUM_MODEL_GROUP_MISSING` naming `convergent` when the router serves no `convergent` group.", "maps_to_ac": "AC-2", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t \"HIVE-ROLE-MISSING\"", "positive_example": "`FULCRUM_MODEL_GROUP_MISSING: the hive's router serves no 'convergent' model group`"}, {"id": "TC-4", "type": "test_criterion", "description": "The role-only check prints `role-only: 0 findings` and exits 0 on the worktree.", "maps_to_ac": "AC-3", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t \"HIVE-NO-MACHINE-NAMES\"", "positive_example": "`bun packages/platform/src/hive/check-role-only.ts` prints `role-only: 0 findings`"}, {"id": "TC-5", "type": "test_criterion", "description": "The role-only check exits 1 naming the file when a module in the hive's graph gains the literal `inference2`.", "maps_to_ac": "AC-3", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t \"HIVE-NO-MACHINE-NAMES\"", "positive_example": "`packages/platform/src/hive/jobs.ts:3 'inference2'` and exit `1`"}]}
-->
