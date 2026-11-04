# HIVE-010 — Read the hive's router from the fleet document and check its three roles with the key

> Sprint: [`sprint-03-fulcrum-runs-on-its-own`](./SPRINT.md) · Wave: B
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 3 · TYPE: INFRA · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: skipped · RED_GREEN_REQUIRED: no
> Assignee: mastra-implementer
> Priority: P0
> Repo: holocron
> Repo Root: /Users/justinrich/Projects/holocron

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** Holocron's existing router probes send no key: `probeRoleHealth` (`resolve-model.ts` 137-172) and `fetchModelInfoRows` (`fulcrum/model-client.ts` 49-80). On `inference1` the real router on 4546 answers them `401`, so it looks down, while `127.0.0.1:4545` answers `200` from a different program (`rogueone.local-loop-fleet-proxy`), so it looks up (risk 26). `inference/telemetry.ts` 652-660 hard-codes `inference1` and `inference2` to classify the serving machine (risk 32).

**Why it matters.** FLOW-HIVE01-models-from-pool-only routes every hive call through this module (HIVE-005), FLOW-HIVE01-lifecycle-independent's `holo hive start` refuses through it (HIVE-008), and gate steps 13, 33 and 36 print its role readiness through `holo hive status` (HIVE-007).

**Current.** No module reads the fleet document. The router's own launch job (FLEET-001) renders the router from the same `~/.fleet/config.json`, and after ROLE-003 the router lists 13 groups, of which the hive needs three.

**Desired.** One small module that finds the host's router from the fleet document, checks the hive's three roles with the key, and turns a response header into a machine name, without naming a machine, a model or a port in code.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Read the router only from the fleet document: `node_id`, then `fleet.nodes[node_id].router.port` and `.router.master_key_env`, then that variable's value from `~/.config/fleet/router.env` (a `KEY=value` file); `HIVE_FLEET_CONFIG` replaces the document path.
- MUST: Return from `checkHiveRoles()` an object with exactly the keys `divergent`, `convergent` and `embed`, each `true` when `/model/info` lists at least one deployment whose `model_name` is that role, and never compare the router's full list with a fixed one.
- MUST: Map a refused connection to `FULCRUM_ROUTER_NOT_RUNNING`, and any answer that is not a `200` JSON object with a `data` array of objects carrying `model_name` to `FULCRUM_ROUTER_NOT_FLEET`; a node with no router entry is `FULCRUM_ROUTER_NOT_RUNNING` and a missing key variable is `FULCRUM_ROUTER_NOT_FLEET`.
- MUST: Map in `servedByFromApiBase` a loopback host (`127.0.0.1`, `localhost`, `::1`) to this node's name, `<name>.<tailnet_suffix>` to `<name>` when `<name>` is a node in the document, and anything else, an empty or a missing header to `null`.
- NEVER: Put a machine name, a model name or a port number in the module, and never fall back to `4545` or any default port.
- NEVER: Print, log, return or put in an error the key, the router address or the port; `JSON.stringify(readHiveRouter())` holds no key.
- NEVER: Change `resolve-model.ts`, `telemetry.ts` or `fulcrum/model-client.ts`; routing hive calls through this module is HIVE-005's.
- STRICTLY: The test runs the module on `inference1` from a release shipped to a private home with `scripts/hive-release.sh --worktree`, and removes that home on every terminal path.
- STRICTLY: Name the one case `HIVE-FLEET-ROUTER` at the start of its `it()` title, and fail closed when `PLATFORM_IT` is not `1` or `inference1` does not answer; never skip.

## SPECIFICATION

**Objective:** Let the hive find its host's router from the fleet document, check its three roles with the key, and name the machine that served a call from the router's response header.

**Success state:** `HIVE-FLEET-ROUTER` passes: on `inference1`, `bun <home>/current/packages/platform/src/hive/fleet-router.ts` prints JSON with exactly the keys `divergent`, `convergent` and `embed`, each equal to whether the keyed `/model/info` read in the same test lists that group, while that list holds more than 3 groups; a real keyed `embed` call's `x-litellm-model-api-base` maps to `inference1` or `inference2`; pointed at port 4545 it exits non-zero with `FULCRUM_ROUTER_NOT_FLEET`, and at 4598 with `FULCRUM_ROUTER_NOT_RUNNING`; no output holds `4546`, `127.0.0.1` or `401`.

## WHY REQUIRED

FLOW-HIVE01-models-from-pool-only routes every call through it, FLOW-HIVE01-lifecycle-independent's `start` refuses through it, and gate steps 13, 33 and 36 print its role readiness; today `probeRoleHealth` and `fetchModelInfoRows` send no key, so the real router looks down and the rogueone proxy on 4545 looks up (risk 26).

## IMPLEMENTATION STEPS

1. Write `packages/platform/src/hive/fleet-router.ts`. `readHiveRouter()` reads and parses the fleet document (`HIVE_FLEET_CONFIG`, else `join(homedir(), '.fleet/config.json')`), takes `node_id`, `fleet.nodes[node_id].router.port`, `.router.master_key_env`, `fleet.tailnet_suffix` and `Object.keys(fleet.nodes)`, and reads the key variable from `~/.config/fleet/router.env` by parsing `KEY=value` lines (no shell). It returns `{ nodeId, port, tailnetSuffix, nodeNames, authorization }`, where `authorization()` returns `Bearer <key>` from a closure. It has no default port.
2. Write `FleetRouterError extends Error` with `code: 'FULCRUM_ROUTER_NOT_RUNNING' | 'FULCRUM_ROUTER_NOT_FLEET'` and messages that name the state only: `FULCRUM_ROUTER_NOT_RUNNING: the hive's model router is not running on this host` and `FULCRUM_ROUTER_NOT_FLEET: the program on the router's port is not the fleet router, or it refused the key`.
3. `checkHiveRoles(router = readHiveRouter())`: `fetch` `http://127.0.0.1:${port}/model/info` with `authorization` and a 10 s `AbortSignal.timeout`; a connection refused is NOT_RUNNING; a non-200 status, a non-JSON body, or a body without a `data` array of objects with string `model_name` is NOT_FLEET; otherwise return `{ divergent, convergent, embed }` from the set of `model_name` values.
4. `servedByFromApiBase(header, router = readHiveRouter())` as CRITICAL CONSTRAINTS say, parsing with `new URL`; a header that does not parse is `null`.
5. Add `if (import.meta.main)`: print `JSON.stringify(await checkHiveRoles())` and exit 0, or on `FleetRouterError` print `{"error":"<code>"}` on stdout and the message on stderr and exit 1.
6. Write `packages/platform/tests/integration/hive/fleet-router.test.ts` with one case `HIVE-FLEET-ROUTER`: ship the worktree to `~/fulcrum-it/<run>` with `scripts/hive-release.sh --id <run>-fr --worktree <repo root>`; on the host run the module with `$HOME/.bun/bin/bun`; read the keyed `/model/info` group names in the host's own shell (key loaded from `router.env`, only names printed); make one keyed `embed` call with `curl -D -` and pass its `x-litellm-model-api-base` to `servedByFromApiBase` in a host-side `bun -e`; rerun the module with `HIVE_FLEET_CONFIG` pointing at copies of the fleet document whose router port is 4545 and 4598; remove the home in `afterAll`.
7. Run the test and the lint, typecheck and boundaries gates, and keep their output.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **router_host** (recorded_external): `inference1` as it is: `~/.fleet/config.json` with `node_id` `inference1` and router port 4546 keyed by `FLEET_ROUTER_MASTER_KEY`, the key in `~/.config/fleet/router.env`, the router running, and `rogueone.local-loop-fleet-proxy` on 127.0.0.1:4545.
  - router port `4546`
  - `master_key_env` `FLEET_ROUTER_MASTER_KEY`
  - 4545 answers `200` from a different program

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The hive finds its router only through the fleet document, checks its three roles with the key, and names serving machines from real headers [PRIMARY]

**GIVEN** `inference1` as it is: the fleet document with router port 4546 keyed by `FLEET_ROUTER_MASTER_KEY`, the key in `router.env`, the router running, and the rogueone proxy on `127.0.0.1:4545` (`router_host`)  
**WHEN** the module runs on the host from a shipped release, a real keyed `embed` call's header is mapped, and the module reruns against copies of the fleet document pointing at 4545 and at 4598  
**THEN** the printed map has exactly the three role keys, each matching the keyed `/model/info` list, which holds more than 3 groups; the header maps to `inference1` or `inference2`; 4545 exits non-zero with `FULCRUM_ROUTER_NOT_FLEET` and 4598 with `FULCRUM_ROUTER_NOT_RUNNING`; no output names an address or the key

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/hive/fleet-router.test.ts` |
| Test function | `HIVE-FLEET-ROUTER` |
| Tier | `integration` |
| Verification service | the real keyed LiteLLM router on `inference1` read with the real fleet document `~/.fleet/config.json` and key file `~/.config/fleet/router.env` on that host; the rogueone proxy on 4545 as the real different program; the module run on the host from a release shipped by `scripts/hive-release.sh` |
| Surface policy | `null` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t "HIVE-FLEET-ROUTER"` |
| Positive example | on `inference1`, `checkHiveRoles()` returns exactly the keys `divergent`, `convergent` and `embed`, each true when `/model/info` lists that group, while the router lists other groups too; `servedByFromApiBase('http://inference2.tail011a51.ts.net:8003/v1')` is `inference2` and `'http://127.0.0.1:8003/v1'` is `inference1` |
| RED input | today an unkeyed `GET http://127.0.0.1:4546/v1/models` on `inference1` answers `401` and `127.0.0.1:4545` answers `200` from rogueone, so the existing probe reads the router down and the proxy up |

SCENARIO_SUMMARY: The real module, shipped to `inference1`, reads the real fleet document and keyed router, maps a real response header, and refuses the rogueone proxy and a dead port by name.

The complete scenario lives in the REQUIREMENT-CONTRACT block at the end of this file.

## VERIFICATION CHECKLIST

- On `inference1`, `bun packages/platform/src/hive/fleet-router.ts` from a shipped release prints the three roles with the boolean the router reports.
- Pointed at port 4545 it exits non-zero with `FULCRUM_ROUTER_NOT_FLEET`; pointed at a port nothing listens on, with `FULCRUM_ROUTER_NOT_RUNNING`.
- No output contains `4546`, `127.0.0.1` or the key.
- `grep -n -E 'inference[12]|4545|4546|qwen|reviewer' packages/platform/src/hive/fleet-router.ts` finds nothing.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify | Positive example |
|---|---|---|---|---|---|
| TC-1 | The module's printed role map holds exactly the keys `divergent`, `convergent` and `embed` when run on `inference1`. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t "HIVE-FLEET-ROUTER"` | `{"divergent":true,"convergent":true,"embed":true}` while `/model/info` lists 13 groups |
| TC-2 | `servedByFromApiBase` maps a real keyed `embed` call's `x-litellm-model-api-base` to `inference1` or `inference2`. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t "HIVE-FLEET-ROUTER"` | `http://inference2.tail011a51.ts.net:8003/v1` maps to `inference2` and `http://127.0.0.1:8003/v1` to `inference1` |
| TC-3 | The module exits non-zero with `FULCRUM_ROUTER_NOT_FLEET` when the fleet document's router port is 4545. | AC-1 | error_handling | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t "HIVE-FLEET-ROUTER"` | stdout `{"error":"FULCRUM_ROUTER_NOT_FLEET"}` and exit `1` |
| TC-4 | The module exits non-zero with `FULCRUM_ROUTER_NOT_RUNNING` when the fleet document's router port is one nothing listens on. | AC-1 | error_handling | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t "HIVE-FLEET-ROUTER"` | stdout `{"error":"FULCRUM_ROUTER_NOT_RUNNING"}` and exit `1` at port 4598 |

## READING LIST (canonical pattern first)

- `packages/platform/src/inference/resolve-model.ts` :137-172 - probeRoleHealth sends no key, so the keyed router looks down (risk 26)
- `packages/platform/src/fulcrum/model-client.ts` :49-80 - fetchModelInfoRows reads /model/info without the key
- `packages/platform/src/inference/telemetry.ts` :613-666 - the response-header read this module's mapping replaces for the hive, and the hard-coded machine classifier (risk 32)
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md` :37-63 - Router, Pool, Source of truth, Machine names: loopback, key, three roles, `127.0.0.1` means the host
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/08-technical-risks.md` :20-23 - risks 24, 25, 26 and 32

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/hive/fleet-router.ts (NEW)
- packages/platform/tests/integration/hive/fleet-router.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/inference/** - hive routing through this module is HIVE-005's
- packages/platform/src/fulcrum/**
- packages/archive/**
- packages/web/**

**SUPERSEDES**

- none

**EXCLUSIVE RESOURCES**

- none

## CAPABILITY CHAIN

- **touches**: CAP-HOST-01
- **provide**: `packages/platform/src/hive/fleet-router.ts` `readHiveRouter()`: this node's `nodeId`, router `port`, the fleet's `tailnetSuffix` and node names, read from the fleet document (`HIVE_FLEET_CONFIG`, else `~/.fleet/config.json`), with the key from `~/.config/fleet/router.env` held in a closure and exposed only as `authorization()`
- **provide**: `checkHiveRoles()`: a keyed `GET /model/info` on `127.0.0.1:<port>` returning exactly `{ divergent, convergent, embed }` booleans; refusals `FULCRUM_ROUTER_NOT_RUNNING` and `FULCRUM_ROUTER_NOT_FLEET` that name the state, never an address or the key
- **provide**: `servedByFromApiBase(header)`: `x-litellm-model-api-base` mapped to a fleet node name, or `null` when it maps to none
- **provide**: `bun packages/platform/src/hive/fleet-router.ts`: prints the role map as JSON, or the refusal code and exit 1
- **consume**: the fleet document `~/.fleet/config.json` (`node_id`, `fleet.nodes.<node>.router.port`, `router.master_key_env`, `fleet.tailnet_suffix`) and the key file `~/.config/fleet/router.env` on the host
- **consume**: the keyed LiteLLM router on `inference1` (port 4546 today, run by FLEET-001's launch job)
- **consume**: `scripts/hive-release.sh` to ship the module to the host for its test (HIVE-002)
- **boundary_contract**: the hive finds its router only through the fleet document; the module has no default port and no machine name
- **boundary_contract**: the role check requires `divergent`, `convergent` and `embed` and ignores every other group the router lists
- **boundary_contract**: no output or error text holds a router address, a port or the key

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Inference host)
- the fleet document `~/models/fleet/fleet.json` (node, router and tailnet fields)
- LiteLLM proxy `GET /model/info` (`data[].model_name`, `data[].litellm_params.api_base`)

**Interaction notes**

- ORDER: readHiveRouter, the error class, checkHiveRoles, servedByFromApiBase, the main block, then the test.
- RED input, for the record (TDD_MODE skipped): today an unkeyed `GET http://127.0.0.1:4546/v1/models` on `inference1` answers `401` and `127.0.0.1:4545` answers `200` from rogueone, so the existing probe reads the router down and the proxy up.
- frontend-designer's CLI contract: `holo hive status` prints `host` as this node's `node_id` from the same document, so `readHiveRouter().nodeId` is that value.
- FLEET-001's launch job renders the router from `/Users/inference1/.fleet/config.json`, the document this module reads; ROLE-001 keeps it at one digest with `fleet.inference1.json`.

**Pattern:**

```ts
// packages/platform/src/hive/fleet-router.ts — the role check
export async function checkHiveRoles(router = readHiveRouter()): Promise<HiveRoles> {
  let res: Response;
  try {
    res = await fetch(`http://127.0.0.1:${router.port}/model/info`, {
      headers: { authorization: router.authorization() },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new FleetRouterError('FULCRUM_ROUTER_NOT_RUNNING');
  }
  const body: unknown = res.ok ? await res.json().catch(() => null) : null;
  const data = (body as { data?: unknown })?.data;
  if (!Array.isArray(data) || !data.every((d) => typeof d?.model_name === 'string')) throw new FleetRouterError('FULCRUM_ROUTER_NOT_FLEET');
  const groups = new Set(data.map((d) => d.model_name as string));
  return { divergent: groups.has('divergent'), convergent: groups.has('convergent'), embed: groups.has('embed') };
}
```

**Pattern source:** packages/platform/src/fulcrum/model-client.ts:49-80 (the unkeyed /model/info read this replaces for the hive)

**Anti-pattern:** A default port or `FLEET_URL` fallback; equality with the router's full group list; a hard-coded `inference1`; an error that prints the URL; logging the parsed document with its key.

## AGENT INSTRUCTIONS (TDD Flow)

TDD_MODE is skipped for this INFRA task. Write the test first and keep its first failing run (the module does not exist) under `.tmp/HIVE-010/`. The test's `embed` call needs the `embed` group on inference1's router, which ROLE-001 (models repo) installs: run the case after ROLE-001 lands, and report the case blocked with the router's answer if it has not. Keep the key inside the host's shell in every test command.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t "HIVE-FLEET-ROUTER"` | exit 0: exactly three role keys matching `/model/info`, a mapped serving node, `FULCRUM_ROUTER_NOT_FLEET` at 4545, `FULCRUM_ROUTER_NOT_RUNNING` at 4598, and no address or key in any output | on `inference1`, `checkHiveRoles()` returns exactly the keys `divergent`, `convergent` and `embed`, each true when `/model/info` lists that group, while the router lists other groups too; `servedByFromApiBase('http://inference2.tail011a51.ts.net:8003/v1')` is `inference2` and `'http://127.0.0.1:8003/v1'` is `inference1` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/hive/fleet-router.ts packages/platform/tests/integration/hive/fleet-router.test.ts` | exit 0 | a clean run on the files this task wrote exits 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 | a clean run on the files this task wrote exits 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a clean run on the files this task wrote exits 0 |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: This module is how the Mastra hive finds its model router, proves its three roles are served and names the machine that served each call; the mastra implementer owns the hive's model wiring.

## EVIDENCE GATES

- the test run output under `.tmp/HIVE-010/`
- the module's three outputs on the host (live router, 4545, 4598)
- every verification gate run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- the module names no machine, model or port, and has no default port
- the role map has exactly three keys and ignores other groups
- 4545 is refused as NOT_FLEET and a dead port as NOT_RUNNING, with no address in the text
- the key never leaves the closure and never reaches stdout, stderr or an error
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** HIVE-002 (the release script its test ships the module to the host with)
- **Blocks:** HIVE-005, HIVE-007, HIVE-008

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/INFRA-TASK-TEMPLATE.md
- ~/Projects/brain/.rosetta/docs/mastra/README.md

## NOTES

- Runtime need, not an edge: case 1's real `embed` call needs ROLE-001's `embed` group on inference1's router (models repo, Wave B, gate step 10). Before it lands the call answers `400 Invalid model name` and the case stays red; the task's code needs nothing from ROLE-001.
- Repair-round rule kept: the role check requires its three roles, not equality with the router's list, which becomes 13 names after ROLE-003.
- surface_policy is null: this is an integration-tier task-local proof of a module run on the host.
- Open owner questions this task waits on: none.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "HIVE-010", "repo": "holocron", "tdd_mode": "skipped", "verification_policy": {"requires_tests": false, "requires_red_evidence": false, "requires_seeded_evidence": true}, "fixtures": {"router_host": {"description": "`inference1` as it is: `~/.fleet/config.json` with `node_id` `inference1` and router port 4546 keyed by `FLEET_ROUTER_MASTER_KEY`, the key in `~/.config/fleet/router.env`, the router running, and `rogueone.local-loop-fleet-proxy` on 127.0.0.1:4545.", "seed_method": "recorded_external", "records": ["router port `4546`", "`master_key_env` `FLEET_ROUTER_MASTER_KEY`", "4545 answers `200` from a different program"]}}, "guardrails": {"write_allowed": ["packages/platform/src/hive/fleet-router.ts (NEW)", "packages/platform/tests/integration/hive/fleet-router.test.ts (NEW)"], "write_prohibited": ["packages/platform/src/inference/** - hive routing through this module is HIVE-005's", "packages/platform/src/fulcrum/**", "packages/archive/**", "packages/web/**"]}, "exclusive_resources": [], "verification_gates": [{"gate": "AC-1", "phase": "task", "owner_task_id": "HIVE-010", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t \"HIVE-FLEET-ROUTER\"", "expected": "exit 0: exactly three role keys matching `/model/info`, a mapped serving node, `FULCRUM_ROUTER_NOT_FLEET` at 4545, `FULCRUM_ROUTER_NOT_RUNNING` at 4598, and no address or key in any output", "positive_example": "on `inference1`, `checkHiveRoles()` returns exactly the keys `divergent`, `convergent` and `embed`, each true when `/model/info` lists that group, while the router lists other groups too; `servedByFromApiBase('http://inference2.tail011a51.ts.net:8003/v1')` is `inference2` and `'http://127.0.0.1:8003/v1'` is `inference1`"}, {"gate": "lint (root)", "phase": "task", "owner_task_id": "HIVE-010", "command": "pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/hive/fleet-router.ts packages/platform/tests/integration/hive/fleet-router.test.ts", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "typecheck (root)", "phase": "task", "owner_task_id": "HIVE-010", "command": "pnpm typecheck", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "boundaries (root)", "phase": "task", "owner_task_id": "HIVE-010", "command": "pnpm fallow:boundaries", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}], "integration_obligations": [], "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN `inference1` as it is: the fleet document with router port 4546 keyed by `FLEET_ROUTER_MASTER_KEY`, the key in `router.env`, the router running, and the rogueone proxy on `127.0.0.1:4545` (`router_host`) WHEN the module runs on the host from a shipped release, a real keyed `embed` call's header is mapped, and the module reruns against copies of the fleet document pointing at 4545 and at 4598 THEN the printed map has exactly the three role keys, each matching the keyed `/model/info` list, which holds more than 3 groups; the header maps to `inference1` or `inference2`; 4545 exits non-zero with `FULCRUM_ROUTER_NOT_FLEET` and 4598 with `FULCRUM_ROUTER_NOT_RUNNING`; no output names an address or the key", "flow_ref": null, "test_file": "packages/platform/tests/integration/hive/fleet-router.test.ts", "test_function": "HIVE-FLEET-ROUTER", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t \"HIVE-FLEET-ROUTER\"", "positive_example": "on `inference1`, `checkHiveRoles()` returns exactly the keys `divergent`, `convergent` and `embed`, each true when `/model/info` lists that group, while the router lists other groups too; `servedByFromApiBase('http://inference2.tail011a51.ts.net:8003/v1')` is `inference2` and `'http://127.0.0.1:8003/v1'` is `inference1`", "red_input": "today an unkeyed `GET http://127.0.0.1:4546/v1/models` on `inference1` answers `401` and `127.0.0.1:4545` answers `200` from rogueone, so the existing probe reads the router down and the proxy up", "test_tier": "integration", "verification_service": "the real keyed LiteLLM router on `inference1` read with the real fleet document `~/.fleet/config.json` and key file `~/.config/fleet/router.env` on that host; the rogueone proxy on 4545 as the real different program; the module run on the host from a release shipped by `scripts/hive-release.sh`", "surface_policy": null, "scenario": {"tier": "visible", "test_tier": "integration", "verification_service": "the real keyed LiteLLM router on `inference1` read with the real fleet document `~/.fleet/config.json` and key file `~/.config/fleet/router.env` on that host; the rogueone proxy on 4545 as the real different program; the module run on the host from a release shipped by `scripts/hive-release.sh`", "topology": "single-node", "negative_control": {"would_fail_if": ["the probe omits the key, so the real router answers `401` and every role reads `false`", "a default port of 4545 is kept, so the rogueone proxy passes as the router", "`servedByFromApiBase` is a hardcoded `inference1`, so the `inference2` header maps wrong", "the role list is a static `true` stub, so a dead port still reports roles", "the check compares the router's whole list with a fixed one, so the 13 names ROLE-003 adds make every role read `false`"]}, "evidence": {"forms": ["stdout"], "examples": [], "required_capture": true}, "build_proof": {"range": "anything that proves the hive finds its router only through the fleet document, checks roles with the key, and names serving machines from real response headers", "examples": []}, "cases": [{"start_ref": "router_host", "action": {"actor": "cli_user", "steps": ["ship the worktree to a private home with `scripts/hive-release.sh --worktree`", "on `inference1` run `bun <home>/current/packages/platform/src/hive/fleet-router.ts`", "make one real keyed `embed` call through the router and pass its `x-litellm-model-api-base` to `servedByFromApiBase`"]}, "end_state": {"must_observe": ["the JSON holds exactly the keys `divergent`, `convergent` and `embed`, each matching the keyed `/model/info` group list read in the same test", "that group list holds more than `3` names (for example `implementer`), and the JSON still has exactly `3` keys", "the mapped name is `inference1` or `inference2`"], "must_not_observe": ["`401`", "`4546` or `127.0.0.1` in the output", "an empty role map", "a `null` mapped name"]}}, {"start_ref": "router_host", "action": {"actor": "cli_user", "steps": ["rerun with `HIVE_FLEET_CONFIG=<copy of ~/.fleet/config.json with router port 4545>`", "rerun with the port set to `4598`, where nothing listens"]}, "end_state": {"must_observe": ["port 4545: exit code not `0` and `FULCRUM_ROUTER_NOT_FLEET`", "port 4598: exit code not `0` and `FULCRUM_ROUTER_NOT_RUNNING`"], "must_not_observe": ["exit `0`", "any role reading `true`", "`127.0.0.1:4598` in the output", "no error code"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "The module's printed role map holds exactly the keys `divergent`, `convergent` and `embed` when run on `inference1`.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t \"HIVE-FLEET-ROUTER\"", "positive_example": "`{\"divergent\":true,\"convergent\":true,\"embed\":true}` while `/model/info` lists 13 groups"}, {"id": "TC-2", "type": "test_criterion", "description": "`servedByFromApiBase` maps a real keyed `embed` call's `x-litellm-model-api-base` to `inference1` or `inference2`.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t \"HIVE-FLEET-ROUTER\"", "positive_example": "`http://inference2.tail011a51.ts.net:8003/v1` maps to `inference2` and `http://127.0.0.1:8003/v1` to `inference1`"}, {"id": "TC-3", "type": "test_criterion", "description": "The module exits non-zero with `FULCRUM_ROUTER_NOT_FLEET` when the fleet document's router port is 4545.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t \"HIVE-FLEET-ROUTER\"", "positive_example": "stdout `{\"error\":\"FULCRUM_ROUTER_NOT_FLEET\"}` and exit `1`"}, {"id": "TC-4", "type": "test_criterion", "description": "The module exits non-zero with `FULCRUM_ROUTER_NOT_RUNNING` when the fleet document's router port is one nothing listens on.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t \"HIVE-FLEET-ROUTER\"", "positive_example": "stdout `{\"error\":\"FULCRUM_ROUTER_NOT_RUNNING\"}` and exit `1` at port 4598"}]}
-->
