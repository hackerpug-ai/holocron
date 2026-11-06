# HIVE-010 — Read the hive's router from the host's fleet document and check its three roles with the key

> Sprint: [`sprint-03-fulcrum-runs-on-its-own`](./SPRINT.md) · Wave: B
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 3 · TYPE: INFRA · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: skipped · RED_GREEN_REQUIRED: no
> Assignee: mastra-implementer
> Priority: P0

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** Holocron's existing router probes send no key and assume a port: `probeRoleHealth` (`resolve-model.ts` 137-175) and `fetchModelInfoRows` (`fulcrum/model-client.ts` 49-80) read `/model/info` unkeyed, `configuredFleetEndpoint` defaults to `127.0.0.1:4545` (`telemetry.ts` 615), and `classifyModelInvocation` names `inference1` and `inference2` in a pattern (`telemetry.ts` 664) (risks 26 and 32). Against the hive's own keyed router, an unkeyed probe reads `401` and the router looks down.

**Why it matters.** FLOW-HIVE01-models-from-pool-only routes every hive call through this module (HIVE-005), `holo hive start` refuses through it (HIVE-008), and gate step 4 prints its role readiness through `holo hive status` (HIVE-007). Gate steps 1 and 2 read the same router this module reads.

**Current.** No module reads the host's fleet document. After HIVE-002 the hive's host holds `~/.fleet/config.json` naming its node, its router port and key variable and its pool, `~/.config/fleet/router.env` holding the key, and a keyed LiteLLM router on loopback serving `divergent`, `convergent` and `embed` from the pool.

**Desired.** One small module, run in-process on the host, that finds the router from the host's fleet document, checks the hive's three roles with the key, and turns a response header into a machine name, without naming a machine, a model or a port in code.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Read the router only from the host's fleet document: `node_id`, then `fleet.nodes[node_id].router.port`, `.router.master_key_env` and `.router.node_set`, and `fleet.tailnet_suffix`; then that key variable's value from `~/.config/fleet/router.env` (`KEY=value` lines, read without a shell). `HIVE_FLEET_CONFIG` replaces the document path.
- MUST: Return from `checkHiveRoles()` an object with exactly the keys `divergent`, `convergent` and `embed`, each `true` when the keyed `/model/info` lists at least one deployment whose `model_name` is that role, and never compare the router's full list with a fixed one.
- MUST: Map a refused connection, a missing document or a node with no router entry to `FULCRUM_ROUTER_NOT_RUNNING`; map any answer that is not a `200` JSON object with a `data` array of objects carrying a string `model_name`, and a missing key variable, to `FULCRUM_ROUTER_NOT_FLEET`.
- MUST: Map in `servedByFromApiBase` a loopback host (`127.0.0.1`, `localhost`, `::1`) to the document's `node_id`, `<name>.<tailnet_suffix>` to `<name>` when `<name>` is a node in the document, and anything else, an empty, an unparsable or a missing header to `null`.
- NEVER: Put a machine name, a model name or a port number in the module, and never fall back to `4545`, `FLEET_URL` or any default port.
- NEVER: Print, log, return or put in an error the key, the router address or the port; `JSON.stringify(readHiveRouter())` holds no key.
- NEVER: Change `resolve-model.ts`, `telemetry.ts` or `fulcrum/model-client.ts`; routing hive calls through this module is HIVE-005's.
- STRICTLY: The test reads the host from `HOLO_HIVE_HOST` and fails naming that variable when it is unset; it fails closed when `PLATFORM_IT` is not `1` or the host does not answer, and never skips.
- STRICTLY: The test runs the module on the host through `hc exec --on $HOLO_HIVE_HOST` (or in-process for `local`) from a release shipped to a private home with `scripts/hive-release.sh --worktree`, keeps the key inside the host's shell, and removes that home on every terminal path.
- STRICTLY: Name the one case `HIVE-FLEET-ROUTER` at the start of its `it()` title.

## SPECIFICATION

**Objective:** Let the hive find its host's router from the host's fleet document, check its three roles with the key, and name the machine that served a call from the router's response header.

**Success state:** `HIVE-FLEET-ROUTER` passes: on the host named by `HOLO_HIVE_HOST`, `bun <home>/current/packages/platform/src/hive/fleet-router.ts` prints JSON with exactly the keys `divergent`, `convergent` and `embed`, each equal to whether the keyed `/model/info` read in the same test lists that group; a real keyed `embed` call's `x-litellm-model-api-base` maps to a machine in the document's pool; a different program on the router's port exits `FULCRUM_ROUTER_NOT_FLEET`, a dead port `FULCRUM_ROUTER_NOT_RUNNING`, and a missing key variable `FULCRUM_ROUTER_NOT_FLEET`; no output holds `127.0.0.1`, a port or the key.

## WHY REQUIRED

FLOW-HIVE01-models-from-pool-only routes every call through it, `holo hive start` (HIVE-008) refuses through it, and gate step 4 prints its role readiness; today the probes send no key and default to a port, so the hive's keyed router would read down (risk 26), and the serving-machine classifier names machines in code (risk 32).

## IMPLEMENTATION STEPS

1. Write `packages/platform/src/hive/fleet-router.ts`. `readHiveRouter(env = process.env)` reads and parses the fleet document (`env.HIVE_FLEET_CONFIG`, else `join(homedir(), '.fleet/config.json')`), takes `node_id`, `fleet.nodes[node_id].router.port`, `.router.master_key_env`, `.router.node_set`, `fleet.tailnet_suffix` and `Object.keys(fleet.nodes)`, and reads the key variable from `join(homedir(), '.config/fleet/router.env')` by parsing `KEY=value` lines (an optional leading `export ` and surrounding quotes stripped). It returns `{ nodeId, port, tailnetSuffix, nodeNames, pool, authorization }`, where `pool` is `node_set` and `authorization()` returns `Bearer <key>` from a closure. It has no default port.
2. Write `FleetRouterError extends Error` with `code: 'FULCRUM_ROUTER_NOT_RUNNING' | 'FULCRUM_ROUTER_NOT_FLEET'` and messages that name the state only: `FULCRUM_ROUTER_NOT_RUNNING: the hive's model router is not running on this host` and `FULCRUM_ROUTER_NOT_FLEET: the program on the router's port is not the fleet router, or it refused the key`.
3. Write `checkHiveRoles(router = readHiveRouter())` as in DESIGN: a keyed `GET http://127.0.0.1:${port}/model/info` with a 10 s `AbortSignal.timeout`; a failed connection is NOT_RUNNING; a non-200 status, a non-JSON body, or a body without a `data` array of objects with a string `model_name` is NOT_FLEET; otherwise `{ divergent, convergent, embed }` from the set of `model_name` values.
4. Write `servedByFromApiBase(header, router = readHiveRouter())` as CRITICAL CONSTRAINTS say, parsing with `new URL`.
5. Add `if (import.meta.main)`: print `JSON.stringify(await checkHiveRoles())` and exit 0, or on `FleetRouterError` print `{"error":"<code>"}` on stdout and the message on stderr and exit 1.
6. Write `packages/platform/tests/integration/hive/fleet-router.test.ts` with one case `HIVE-FLEET-ROUTER` running the two scenario cases: ship the worktree to `~/fulcrum-it/<run>` with `scripts/hive-release.sh --id <run>-fr --worktree <repo root>`; on the host run the module, read the keyed group names and one keyed `embed` call's header in the host's own shell (key loaded from `router.env`, only names and the header printed), map the header and the four fixed inputs in a host-side `bun -e`; in one host call pick two free loopback ports with `python3`, serve one with `python3 -m http.server --bind 127.0.0.1` from an empty folder and leave the other dead, and rerun the module with `HIVE_FLEET_CONFIG` copies pointing at each, and at a copy whose `master_key_env` is `HIVE_IT_ABSENT_KEY`; count the key in every output on the host; remove the home in `afterAll`.
7. Run the test and the lint, typecheck and boundaries gates, and keep their output.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **router_host** (cli): The host named by `HOLO_HIVE_HOST` after HIVE-002's prepare script (`kamino` this sprint): `~/.fleet/config.json` with `node_id` `kamino`, `fleet.nodes.kamino.router` port `4546`, `master_key_env` `FLEET_ROUTER_MASTER_KEY` and `node_set` `inference1`, `inference2`; the key in `~/.config/fleet/router.env`; the keyed LiteLLM router active under `fulcrum-hive-router.service` on `127.0.0.1:4546`, serving `divergent`, `convergent` and `embed` from both pool machines; no `~/fulcrum-it/<run>` yet.
  - router port `4546` in the fleet document
  - `master_key_env` `FLEET_ROUTER_MASTER_KEY`
  - pool `node_set` of 2 machines
  - 6 router deployments: 3 roles on 2 pool machines
  - 0 entries under `~/fulcrum-it/<run>`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The hive finds its router only through the host's fleet document, checks its three roles with the key, refuses what is not its router by name, and names serving machines from real headers [PRIMARY]

**GIVEN** the host named by `HOLO_HIVE_HOST` after HIVE-002's preparation: its fleet document, its key file and its keyed router serving the three roles from the pool (`router_host`)  
**WHEN** the module runs on the host from a shipped release, a real keyed `embed` call's header is mapped, and the module reruns against copies of the fleet document pointing at a different program, at a dead port, and at a key variable that does not exist  
**THEN** the printed map has exactly the three role keys, each matching the keyed `/model/info` list; the header maps to a pool machine; the different program and the missing key exit `FULCRUM_ROUTER_NOT_FLEET` and the dead port `FULCRUM_ROUTER_NOT_RUNNING`; no output names an address, a port or the key

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/hive/fleet-router.test.ts` |
| Test function | `HIVE-FLEET-ROUTER` |
| Tier | `integration` |
| Verification service | the real keyed LiteLLM router on the host named by `HOLO_HIVE_HOST` (`kamino` this sprint), read with that host's real fleet document `~/.fleet/config.json` and key file `~/.config/fleet/router.env`; a real embedding call served by a pool machine; a real `python3 -m http.server` as the different program on a port; the module run on the host through Herdr `hc exec` from a release shipped by `scripts/hive-release.sh` |
| Surface policy | `null` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t "HIVE-FLEET-ROUTER"` |
| Positive example | on `kamino`, the module prints `{"divergent":true,"convergent":true,"embed":true}` while the keyed group list is `convergent divergent embed`; the embed call's header `http://inference2.tail011a51.ts.net:8003/v1` maps to `inference2`, and `http://127.0.0.1:8003/v1` maps to `kamino` |
| RED input | today `bun packages/platform/src/hive/fleet-router.ts` fails `Module not found`, and an unkeyed `GET http://127.0.0.1:4546/model/info` on the prepared host answers `401`, so the existing unkeyed probe reads the hive's router down |

SCENARIO_SUMMARY: The real module, shipped to the host through Herdr, reads the host's real fleet document and keyed router, maps a real response header to a pool machine, and refuses a real different program, a dead port and a missing key by name with no address or key in its output.

The complete scenario lives in the REQUIREMENT-CONTRACT block at the end of this file.

## VERIFICATION CHECKLIST

- On the host, `bun packages/platform/src/hive/fleet-router.ts` from a shipped release prints the three roles with the booleans the keyed router reports.
- Pointed at a different program it exits 1 with `FULCRUM_ROUTER_NOT_FLEET`; at a port nothing listens on, with `FULCRUM_ROUTER_NOT_RUNNING`; with an absent key variable, with `FULCRUM_ROUTER_NOT_FLEET`.
- No output contains `127.0.0.1`, a port or the key.
- `grep -n -E 'inference[12]|kamino|holocron|4545|4546|8003|qwen|Qwen|reviewer' packages/platform/src/hive/fleet-router.ts` finds nothing.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify | Positive example |
|---|---|---|---|---|---|
| TC-1 | The module's printed role map holds exactly the keys `divergent`, `convergent` and `embed` when run on the prepared host. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t "HIVE-FLEET-ROUTER"` | `{"divergent":true,"convergent":true,"embed":true}` |
| TC-2 | Each role value equals whether the keyed `/model/info` group list holds that role when both are read in the same test. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t "HIVE-FLEET-ROUTER"` | group list `convergent divergent embed` and every role `true` |
| TC-3 | `servedByFromApiBase` maps a real keyed `embed` call's `x-litellm-model-api-base` to a machine in the fleet document's pool. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t "HIVE-FLEET-ROUTER"` | `http://inference1.tail011a51.ts.net:8003/v1` maps to `inference1`, a member of `node_set` |
| TC-4 | `servedByFromApiBase` returns `null` when the header's host is not a node in the fleet document. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t "HIVE-FLEET-ROUTER"` | `http://not-a-node.tail011a51.ts.net:8003/v1` maps to `null` |
| TC-5 | The module exits `1` with `FULCRUM_ROUTER_NOT_FLEET` when the fleet document's router port names a different program. | AC-1 | error_handling | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t "HIVE-FLEET-ROUTER"` | stdout `{"error":"FULCRUM_ROUTER_NOT_FLEET"}` against `python3 -m http.server` on that port |
| TC-6 | The module exits `1` with `FULCRUM_ROUTER_NOT_RUNNING` when nothing listens on the fleet document's router port. | AC-1 | error_handling | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t "HIVE-FLEET-ROUTER"` | stdout `{"error":"FULCRUM_ROUTER_NOT_RUNNING"}` at a free port |
| TC-7 | The module exits `1` with `FULCRUM_ROUTER_NOT_FLEET` when `router.env` holds no value for the document's key variable. | AC-1 | error_handling | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t "HIVE-FLEET-ROUTER"` | stdout `{"error":"FULCRUM_ROUTER_NOT_FLEET"}` with `master_key_env` `HIVE_IT_ABSENT_KEY` |
| TC-8 | The host-side count of module output lines holding the router key is `0` across every run in the test. | AC-1 | security | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t "HIVE-FLEET-ROUTER"` | `0` from `grep -c -F "$FLEET_ROUTER_MASTER_KEY"` in the host's shell over the piped outputs |
| TC-9 | No module output holds `127.0.0.1` when the module refuses a port. | AC-1 | security | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t "HIVE-FLEET-ROUTER"` | the three refusal outputs hold only `{"error":…}` and the state message |

## READING LIST (canonical pattern first)

- `packages/platform/src/inference/resolve-model.ts` :137-175 - probeRoleHealth sends no key, so a keyed router looks down (risk 26)
- `packages/platform/src/fulcrum/model-client.ts` :49-80 - fetchModelInfoRows reads /model/info without the key, the read this module replaces for the hive
- `packages/platform/src/inference/telemetry.ts` :613-668 - the default `:4545` endpoint, the `x-litellm-model-api-base` header read, and the machine-name pattern this module's mapping replaces for the hive (risk 32)
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md` :37-63 - Router, Pool, Source of truth, Machine names: loopback, key, three roles, `127.0.0.1` means the host
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/08-technical-risks.md` :20-23 - risks 24, 25, 26 and 32
- `.spec/prds/archive-fulcrum-split/ROADMAP.md` :448-451 - gate steps 1, 2 and 4: the router's pairs, a keyed call's header, and the role readiness `holo hive status` prints

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/hive/fleet-router.ts (NEW)
- packages/platform/tests/integration/hive/fleet-router.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/inference/** - hive routing through this module is HIVE-005's
- packages/platform/src/fulcrum/**
- packages/archive/**
- packages/web/**
- scripts/** - the host's preparation and release are HIVE-002's

**SUPERSEDES**

- none

**EXCLUSIVE RESOURCES**

- none

## CAPABILITY CHAIN

- **touches**: CAP-HOST-01
- **provide**: `packages/platform/src/hive/fleet-router.ts` `readHiveRouter()`: this node's `nodeId`, router `port`, the fleet's `tailnetSuffix`, `nodeNames` and `pool` (`router.node_set`), read from the host's fleet document (`HIVE_FLEET_CONFIG`, else `~/.fleet/config.json`), with the key from `~/.config/fleet/router.env` held in a closure and exposed only as `authorization()`
- **provide**: `checkHiveRoles()`: a keyed `GET /model/info` on `127.0.0.1:<port>` returning exactly `{ divergent, convergent, embed }` booleans; refusals `FULCRUM_ROUTER_NOT_RUNNING` and `FULCRUM_ROUTER_NOT_FLEET` (class `FleetRouterError`) that name the state, never an address, a port or the key
- **provide**: `servedByFromApiBase(header)`: `x-litellm-model-api-base` mapped to a fleet node name, or `null` when it maps to none; HIVE-005 checks the result against `pool`
- **provide**: `bun packages/platform/src/hive/fleet-router.ts`: prints the role map as JSON, or `{"error":"<code>"}` and exit 1
- **consume**: the host's fleet document `~/.fleet/config.json` (`node_id`, `fleet.nodes.<node_id>.router.{port, master_key_env, node_set}`, `fleet.tailnet_suffix`, `fleet.nodes`) and the key file `~/.config/fleet/router.env` written by HIVE-002
- **consume**: the host's keyed LiteLLM router on loopback (HIVE-002's `fulcrum-hive-router.service`)
- **consume**: `scripts/hive-release.sh --worktree` to ship the module to the host for its test (HIVE-002)
- **boundary_contract**: the hive finds its router only through the host's fleet document; the module has no default port and no machine name
- **boundary_contract**: the role check requires `divergent`, `convergent` and `embed` and ignores every other group the router lists
- **boundary_contract**: no output or error text holds a router address, a port or the key
- **boundary_contract**: the module runs in-process on the host; the operator reaches it only through Herdr (`holo hive` over `hc exec`, HIVE-007)

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Inference host)
- the host's fleet document written by HIVE-002 (`node_id`, `fleet.nodes.<node>.router`, `fleet.tailnet_suffix`)
- LiteLLM proxy `GET /model/info` (`data[].model_name`, `data[].litellm_params.api_base`) and its `x-litellm-model-api-base` response header

**Interaction notes**

- ORDER: readHiveRouter, the error class, checkHiveRoles, servedByFromApiBase, the main block, then the test.
- RED input, for the record (TDD_MODE skipped): today `bun packages/platform/src/hive/fleet-router.ts` fails `Module not found`, and an unkeyed `/model/info` on the prepared host answers `401`.
- `holo hive status` (HIVE-007) runs on the host through `hc exec` with `HOLO_HIVE_HOST=local`, so this module always reads the host's own files in-process; it never opens a connection across machines.
- `pool` is returned so HIVE-005 can hold every `served_by` to the pool; `servedByFromApiBase` itself maps any node in the document, so a call the host served itself reads as the host's name and fails that pool check rather than reading as unknown.
- `hc exec` passes argv as given and does not expand `~`; every host path in a test command is expanded in the host's shell.

**Pattern:**

```ts
// packages/platform/src/hive/fleet-router.ts — the role check and the serving-machine mapping
export async function checkHiveRoles(router: HiveRouter = readHiveRouter()): Promise<HiveRoles> {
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
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data) || !data.every((d) => typeof d?.model_name === 'string')) {
    throw new FleetRouterError('FULCRUM_ROUTER_NOT_FLEET');
  }
  const groups = new Set(data.map((d) => d.model_name as string));
  return { divergent: groups.has('divergent'), convergent: groups.has('convergent'), embed: groups.has('embed') };
}

export function servedByFromApiBase(header: string | null | undefined, router: HiveRouter = readHiveRouter()): string | null {
  let host: string;
  try { host = new URL(header ?? '').hostname; } catch { return null; }
  if (['127.0.0.1', 'localhost', '[::1]', '::1'].includes(host)) return router.nodeId;
  const suffix = `.${router.tailnetSuffix}`;
  const name = host.endsWith(suffix) ? host.slice(0, -suffix.length) : '';
  return router.nodeNames.includes(name) ? name : null;
}
```

**Pattern source:** packages/platform/src/fulcrum/model-client.ts:49-80 (the unkeyed /model/info read this replaces for the hive)

**Anti-pattern:** A default port or `FLEET_URL` fallback; equality with the router's full group list; a hard-coded machine name; an error that prints the URL; logging the parsed document with its key; reading the key through a shell.

## AGENT INSTRUCTIONS (TDD Flow)

TDD_MODE is skipped for this INFRA task. Write the test first and keep its first failing run (the module does not exist) under `.tmp/HIVE-010/`. The case needs HIVE-002's prepared host and release script; run it after HIVE-002 lands, and report the case blocked with the host's answer if the router is not there. Keep the key inside the host's shell in every test command.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t "HIVE-FLEET-ROUTER"` | exit 0: exactly three role keys matching the keyed `/model/info`, a header mapped to a pool machine, `FULCRUM_ROUTER_NOT_FLEET` for the different program and the missing key, `FULCRUM_ROUTER_NOT_RUNNING` for the dead port, and no address, port or key in any output | with `HOLO_HIVE_HOST=kamino`, the role map `{"divergent":true,"convergent":true,"embed":true}`, the header mapped to `inference1`, then the three refusals |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/hive/fleet-router.ts packages/platform/tests/integration/hive/fleet-router.test.ts` | exit 0 | a clean run on the files this task wrote exits 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 | a clean run on the files this task wrote exits 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a clean run on the files this task wrote exits 0 |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: This module is how the Mastra hive finds its model router on its host, proves its three roles are served and names the machine that served each call; the mastra implementer owns the hive's model wiring.

## EVIDENCE GATES

- the test run output under `.tmp/HIVE-010/`
- the module's outputs on the host (live router, different program, dead port, absent key)
- every verification gate run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- the module names no machine, model or port, and has no default port
- the role map has exactly three keys and ignores other groups
- a different program and a missing key are refused as NOT_FLEET and a dead port as NOT_RUNNING, with no address in the text
- the key never leaves the closure and never reaches stdout, stderr or an error
- the test reads the host only from `HOLO_HIVE_HOST` and never skips
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** HIVE-002 (the release script and the prepared host router its task-local test runs against)
- **Blocks:** HIVE-005, HIVE-007, HIVE-008, HIVE-009

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/INFRA-TASK-TEMPLATE.md
- ~/Projects/brain/.rosetta/docs/mastra/README.md

## NOTES

- Re-planned 2026-11-04 (roadmap commit fcf04b190): the router is the hive host's own, provisioned by HIVE-002 on the host named by `HOLO_HIVE_HOST` (`kamino` this sprint), and the test reaches the host through Herdr instead of SSH to `inference1`.
- The earlier plan's runtime need on ROLE-001's `embed` group is gone: ROLE-001, ROLE-003, ROLE-004 and FLEET-001 moved to Sprint 18, and the host's own router already serves `embed` from both pool machines.
- The earlier negative control used the rogueone proxy on `inference1`'s port 4545. `kamino` has no such program, so the test starts its own real `python3 -m http.server` on a free loopback port as the different program; the oracle (a non-router answer reads `FULCRUM_ROUTER_NOT_FLEET`) is unchanged.
- The earlier "more than 3 groups" observation needed the fleet's 13-group router; the host's router serves exactly the three roles (gate step 1), so the rule that the check ignores other groups is held by the code pattern and the review criteria, not by a live observation in this sprint.
- Dependency kept on HIVE-002: the code needs nothing from it, but the task-local case needs its release script and its prepared router, and no locked flow replays this case.
- surface_policy is null: this is an integration-tier task-local proof of a module run on the host.
- Open owner questions this task waits on: none.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "HIVE-010", "tdd_mode": "skipped", "verification_policy": {"requires_tests": false, "requires_red_evidence": false, "requires_seeded_evidence": true}, "fixtures": {"router_host": {"description": "The host named by `HOLO_HIVE_HOST` after HIVE-002's prepare script (`kamino` this sprint): `~/.fleet/config.json` with `node_id` `kamino`, `fleet.nodes.kamino.router` port `4546`, `master_key_env` `FLEET_ROUTER_MASTER_KEY` and `node_set` `inference1`, `inference2`; the key in `~/.config/fleet/router.env`; the keyed LiteLLM router active under `fulcrum-hive-router.service` on `127.0.0.1:4546`, serving `divergent`, `convergent` and `embed` from both pool machines; no `~/fulcrum-it/<run>` yet.", "seed_method": "cli", "records": ["router port `4546` in the fleet document", "`master_key_env` `FLEET_ROUTER_MASTER_KEY`", "pool `node_set` of 2 machines", "6 router deployments: 3 roles on 2 pool machines", "0 entries under `~/fulcrum-it/<run>`"]}}, "guardrails": {"write_allowed": ["packages/platform/src/hive/fleet-router.ts (NEW)", "packages/platform/tests/integration/hive/fleet-router.test.ts (NEW)"], "write_prohibited": ["packages/platform/src/inference/** - hive routing through this module is HIVE-005's", "packages/platform/src/fulcrum/**", "packages/archive/**", "packages/web/**", "scripts/** - the host's preparation and release are HIVE-002's"]}, "exclusive_resources": [], "verification_gates": [{"gate": "AC-1", "phase": "task", "owner_task_id": "HIVE-010", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t \"HIVE-FLEET-ROUTER\"", "expected": "exit 0: exactly three role keys matching the keyed `/model/info`, a header mapped to a pool machine, `FULCRUM_ROUTER_NOT_FLEET` for the different program and the missing key, `FULCRUM_ROUTER_NOT_RUNNING` for the dead port, and no address, port or key in any output", "positive_example": "with `HOLO_HIVE_HOST=kamino`, the role map `{\"divergent\":true,\"convergent\":true,\"embed\":true}`, the header mapped to `inference1`, then the three refusals"}, {"gate": "lint (root)", "phase": "task", "owner_task_id": "HIVE-010", "command": "pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/hive/fleet-router.ts packages/platform/tests/integration/hive/fleet-router.test.ts", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "typecheck (root)", "phase": "task", "owner_task_id": "HIVE-010", "command": "pnpm typecheck", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "boundaries (root)", "phase": "task", "owner_task_id": "HIVE-010", "command": "pnpm fallow:boundaries", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}], "integration_obligations": [], "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN the host named by `HOLO_HIVE_HOST` after HIVE-002's preparation: its fleet document, its key file and its keyed router serving the three roles from the pool (`router_host`) WHEN the module runs on the host from a shipped release, a real keyed `embed` call's header is mapped, and the module reruns against copies of the fleet document pointing at a different program, at a dead port, and at a key variable that does not exist THEN the printed map has exactly the three role keys, each matching the keyed `/model/info` list; the header maps to a pool machine; the different program and the missing key exit `FULCRUM_ROUTER_NOT_FLEET` and the dead port `FULCRUM_ROUTER_NOT_RUNNING`; no output names an address, a port or the key", "flow_ref": null, "test_file": "packages/platform/tests/integration/hive/fleet-router.test.ts", "test_function": "HIVE-FLEET-ROUTER", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t \"HIVE-FLEET-ROUTER\"", "positive_example": "on `kamino`, the module prints `{\"divergent\":true,\"convergent\":true,\"embed\":true}` while the keyed group list is `convergent divergent embed`; the embed call's header `http://inference2.tail011a51.ts.net:8003/v1` maps to `inference2`, and `http://127.0.0.1:8003/v1` maps to `kamino`", "red_input": "today `bun packages/platform/src/hive/fleet-router.ts` fails `Module not found`, and an unkeyed `GET http://127.0.0.1:4546/model/info` on the prepared host answers `401`, so the existing unkeyed probe reads the hive's router down", "test_tier": "integration", "verification_service": "the real keyed LiteLLM router on the host named by `HOLO_HIVE_HOST` (`kamino` this sprint), read with that host's real fleet document `~/.fleet/config.json` and key file `~/.config/fleet/router.env`; a real embedding call served by a pool machine; a real `python3 -m http.server` as the different program on a port; the module run on the host through Herdr `hc exec` from a release shipped by `scripts/hive-release.sh`", "surface_policy": null, "scenario": {"tier": "visible", "test_tier": "integration", "verification_service": "the real keyed LiteLLM router on the host named by `HOLO_HIVE_HOST` (`kamino` this sprint), read with that host's real fleet document `~/.fleet/config.json` and key file `~/.config/fleet/router.env`; a real embedding call served by a pool machine; a real `python3 -m http.server` as the different program on a port; the module run on the host through Herdr `hc exec` from a release shipped by `scripts/hive-release.sh`", "topology": "multi-node", "negative_control": {"would_fail_if": ["the probe omits the key, so the real router answers `401` and the module exits `FULCRUM_ROUTER_NOT_FLEET` on the live document", "a default port is kept, so a document whose router port is dead still reaches some program and does not exit `FULCRUM_ROUTER_NOT_RUNNING`", "the role list is a static `true` stub, so the different program on the port still reports roles", "any `200` is taken as the router, so the `python3 -m http.server` program does not read `FULCRUM_ROUTER_NOT_FLEET`", "`servedByFromApiBase` returns a hardcoded machine name, so a header naming the other pool machine maps wrong or a name outside the document maps to a machine", "the check compares the router's whole list with a fixed one, so a router serving more groups than the hive's three reads every role `false`", "an error message carries the request URL, so `127.0.0.1` or the router's port appears in the output"]}, "evidence": {"forms": ["stdout", "api_response"], "examples": ["`{\"divergent\":true,\"convergent\":true,\"embed\":true}` beside the keyed group list `convergent divergent embed`", "`{\"error\":\"FULCRUM_ROUTER_NOT_FLEET\"}` and exit `1` against the different program"], "required_capture": true}, "build_proof": {"range": "anything that proves the hive finds its router only through the host's fleet document, checks its three roles with the key, refuses a different program, a dead port and a missing key by name, and names the serving machine from the router's real response header", "examples": ["a module that parses the fleet document and the key file and holds the key in a closure", "a keyed `/model/info` read mapped to three booleans", "a `new URL` parse of `x-litellm-model-api-base` checked against the document's node names"]}, "cases": [{"start_ref": "router_host", "action": {"actor": "cli_user", "steps": ["ship the worktree to `~/fulcrum-it/<run>` with `HOLO_HIVE_HOST=$HOLO_HIVE_HOST HOLO_HIVE_HOME=~/fulcrum-it/<run> bash scripts/hive-release.sh --id <run>-fr --worktree <repo root>`", "through `hc exec --on $HOLO_HIVE_HOST`, run `bun ~/fulcrum-it/<run>/current/packages/platform/src/hive/fleet-router.ts`", "in the host's own shell, load `~/.config/fleet/router.env` and print only the `model_name` values of the keyed `/model/info`", "in the host's own shell, make one keyed `embed` call (`POST /v1/embeddings`) and print only its `x-litellm-model-api-base` value; pass that value to `servedByFromApiBase` in a host-side `bun -e` importing the shipped module", "pass `http://127.0.0.1:8003/v1`, `http://not-a-node.<tailnet_suffix>:8003/v1`, `not a url` and an empty string to `servedByFromApiBase` the same way", "read the pool (`router.node_set`) and the node id from the host's fleet document"]}, "end_state": {"must_observe": ["the module exits `0` and its JSON has exactly the keys `divergent`, `convergent` and `embed`", "each key is `true` exactly when the keyed group list printed in the same test holds that name; on the prepared host that list holds all three and the map reads `true` 3 of 3 times", "the real embed call's header maps to a machine in the document's pool", "`http://127.0.0.1:8003/v1` maps to the document's `node_id`, and the other three inputs map to `null`"], "must_not_observe": ["an empty role map `{}` (0 keys)", "a fourth key in the role map", "`401` in any output", "`127.0.0.1` or the router's port in the module's output", "a `null` mapping for the real header"]}}, {"start_ref": "router_host", "action": {"actor": "cli_user", "steps": ["in one host call, start `python3 -m http.server --bind 127.0.0.1 <free port A>` in an empty folder under the private home and run the module with `HIVE_FLEET_CONFIG` pointing at a copy of the fleet document whose router port is `<free port A>`, then stop that server", "run the module with a copy whose router port is `<free port B>`, a port the same host call found free and nothing listens on", "run the module with a copy whose `master_key_env` is `HIVE_IT_ABSENT_KEY`, a variable `router.env` does not hold", "send every captured output of both cases to the host and count, in the host's own shell, the lines holding the key value"]}, "end_state": {"must_observe": ["port A: exit code `1`, stdout `{\"error\":\"FULCRUM_ROUTER_NOT_FLEET\"}`", "port B: exit code `1`, stdout `{\"error\":\"FULCRUM_ROUTER_NOT_RUNNING\"}`", "absent key variable: exit code `1`, stdout `{\"error\":\"FULCRUM_ROUTER_NOT_FLEET\"}`", "the host-side key count is `0`"], "must_not_observe": ["exit code `0`", "any role reading `true`", "`127.0.0.1`, port A or port B in the output", "an empty stdout (0 bytes) with no error code"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "The module's printed role map holds exactly the keys `divergent`, `convergent` and `embed` when run on the prepared host.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t \"HIVE-FLEET-ROUTER\"", "positive_example": "`{\"divergent\":true,\"convergent\":true,\"embed\":true}`"}, {"id": "TC-2", "type": "test_criterion", "description": "Each role value equals whether the keyed `/model/info` group list holds that role when both are read in the same test.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t \"HIVE-FLEET-ROUTER\"", "positive_example": "group list `convergent divergent embed` and every role `true`"}, {"id": "TC-3", "type": "test_criterion", "description": "`servedByFromApiBase` maps a real keyed `embed` call's `x-litellm-model-api-base` to a machine in the fleet document's pool.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t \"HIVE-FLEET-ROUTER\"", "positive_example": "`http://inference1.tail011a51.ts.net:8003/v1` maps to `inference1`, a member of `node_set`"}, {"id": "TC-4", "type": "test_criterion", "description": "`servedByFromApiBase` returns `null` when the header's host is not a node in the fleet document.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t \"HIVE-FLEET-ROUTER\"", "positive_example": "`http://not-a-node.tail011a51.ts.net:8003/v1` maps to `null`"}, {"id": "TC-5", "type": "test_criterion", "description": "The module exits `1` with `FULCRUM_ROUTER_NOT_FLEET` when the fleet document's router port names a different program.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t \"HIVE-FLEET-ROUTER\"", "positive_example": "stdout `{\"error\":\"FULCRUM_ROUTER_NOT_FLEET\"}` against `python3 -m http.server` on that port"}, {"id": "TC-6", "type": "test_criterion", "description": "The module exits `1` with `FULCRUM_ROUTER_NOT_RUNNING` when nothing listens on the fleet document's router port.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t \"HIVE-FLEET-ROUTER\"", "positive_example": "stdout `{\"error\":\"FULCRUM_ROUTER_NOT_RUNNING\"}` at a free port"}, {"id": "TC-7", "type": "test_criterion", "description": "The module exits `1` with `FULCRUM_ROUTER_NOT_FLEET` when `router.env` holds no value for the document's key variable.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t \"HIVE-FLEET-ROUTER\"", "positive_example": "stdout `{\"error\":\"FULCRUM_ROUTER_NOT_FLEET\"}` with `master_key_env` `HIVE_IT_ABSENT_KEY`"}, {"id": "TC-8", "type": "test_criterion", "description": "The host-side count of module output lines holding the router key is `0` across every run in the test.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t \"HIVE-FLEET-ROUTER\"", "positive_example": "`0` from `grep -c -F \"$FLEET_ROUTER_MASTER_KEY\"` in the host's shell over the piped outputs"}, {"id": "TC-9", "type": "test_criterion", "description": "No module output holds `127.0.0.1` when the module refuses a port.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/fleet-router.test.ts -t \"HIVE-FLEET-ROUTER\"", "positive_example": "the three refusal outputs hold only `{\"error\":…}` and the state message"}]}
-->

## Handoff

```json
{
  "task": "HIVE-010",
  "commit_sha": "d40b6395e94672a37ea804aa72bec49e6294d7a5",
  "done": "Added `packages/platform/src/hive/fleet-router.ts`, the module through which the hive finds its own host's keyed router: `readHiveRouter()` takes `node_id`, `fleet.nodes[node_id].router.{port,master_key_env,node_set}` and `fleet.tailnet_suffix` from the host's fleet document (`HIVE_FLEET_CONFIG`, else `~/.fleet/config.json`) and the key from `~/.config/fleet/router.env` read as a file into a closure reachable only as `authorization()`, with no default port and no fallback; `checkHiveRoles()` reads `/model/info` WITH the key and returns exactly `{divergent, convergent, embed}`; `servedByFromApiBase()` maps `x-litellm-model-api-base` to a fleet node (loopback to this node, `<name>.<tailnet_suffix>` to `<name>` when the document names it, anything else to `null`); refusals are `FULCRUM_ROUTER_NOT_RUNNING` and `FULCRUM_ROUTER_NOT_FLEET` and name only the state. Added `packages/platform/tests/integration/hive/fleet-router.test.ts`, one case `HIVE-FLEET-ROUTER` that ships the worktree to `~/fulcrum-it/<run>` with `scripts/hive-release.sh --worktree`, runs the module there through `hc exec`, reads the keyed group list and one keyed embedding call's header in the host's own shell, maps the header plus the four fixed inputs in a host-side `bun -e`, then runs the module against a real `python3 -m http.server` on a free loopback port, a free loopback port nothing listens on, and a document naming the absent `HIVE_IT_ABSENT_KEY` — all in one host call, with the key counted on the host over every output and the private home removed on every terminal path. Verified on `kamino`: `{\"divergent\":true,\"convergent\":true,\"embed\":true}` beside the keyed list `convergent divergent embed`, the real header mapped to a pool member (inference2, then inference1 on the re-run — the router round-robins) and loopback to `kamino`, the different program and the absent key exiting `FULCRUM_ROUTER_NOT_FLEET`, the dead port `FULCRUM_ROUTER_NOT_RUNNING`, zero address lines, zero port lines, zero key lines. Two REDs were captured, both kept: `red/AC-1-red-a-test-file-absent.txt` (no test file, before writing the test) and `red/AC-1-TC-1-9-red-b-module-absent.txt` (module absent on the host, before writing the module); the proof rows cite the behavioural one.",
  "deviations": [
    "The observations in the green receipt come from the same verify run with `--reporter=verbose`, because vitest's default reporter prints a passing test's console output only under that reporter; the artifact also carries the task's exact command twice, exit 0 both times — once on the tree that was committed unchanged and once at HEAD `cb9da8682` (verbose GREEN run also in the same file).",
    "The green receipt was captured before the commit on a byte-identical tree, then reproduced at HEAD; `pnpm biome check --write` reported `No fixes applied` between the run and the commit, so no receipt can describe a tree other than the one landed.",
    "I added a mutation sanity check to the green artifact (authorization header stripped from a copy of the module, run on the real host): the real router answers 401 and the mutant refuses with `FULCRUM_ROUTER_NOT_FLEET`, which is stronger evidence than the case alone and is labelled as a mutation, not as an AC observation."
  ],
  "concerns": [
    "The embedding call's `x-litellm-model-api-base` varies between runs — LiteLLM round-robins across both pool machines, so it read `inference2` on one run and `inference1` on the next; the assertion only requires a pool member, so this is expected, but a reviewer diffing runs will see it.",
    "The dead-port half of case 2 picks a free ephemeral loopback port with `python3` and never binds it; an unrelated process could take that port between picking and probing, which would make that run read `FULCRUM_ROUTER_NOT_FLEET` instead of NOT_RUNNING.",
    "One case is ~2.2 minutes because `hive-release.sh --worktree` ships 536 MB in 77 7-MB chunks over `hc exec`; that cost is the tracked `.spec/**/.gate-evidence` movies in the tree, not this module.",
    "`~/fulcrum-it` on `kamino` holds other sessions' leftovers (`hivemw3750tnbqcn` at 3.6 GB, plus a `rd*` home whose name changed between my checks while other sessions ran); the case removes only its own home and prints the sibling count read-only, so a non-zero count there is not a leak by this task."
  ],
  "findings": [
    "`kamino` is shared with sibling sprint sessions: a concurrent session created and left `~/fulcrum-it/rddeadbeef0001` (later `rd6883f6030bf`) during my runs, so any assertion on the count of homes under `~/fulcrum-it` would be unstable — this case asserts only that its own home is gone.",
    "The tracked `.spec/**/.gate-evidence/**` movies (three ~15-22 MB `.mov` files, plus tracked `.tmp/*.log` files) make the shipped worktree 536 MB / ~15k files, so every `hive-release.sh --worktree` run costs ~2 minutes of transfer; excluding gate evidence from the release tar would make every hive host test materially cheaper.",
    "Root `pnpm typecheck` excludes `packages/platform/**` (root `tsconfig.json` has `packages/platform/**/*` in `exclude`), so this change is typechecked only by `packages/platform/lefthook.yml`'s `platform-typecheck`; I ran both and both are in the receipt.",
    "`hc exec` silently drops an empty argv element and the remote non-login shell has no `TMPDIR`, so `sed -i '' <script>` over Herdr consumed the script as `-i`'s argument and `$TMPDIR`-based scratch landed at `/`; both are recorded in the green artifact as failed mutation attempts before the corrected one.",
    "An unkeyed `GET /model/info` on `kamino`'s router answers 401 and the keyed one 200 — measured on the host and recorded in the green artifact — which is exactly why the existing unkeyed probes (`resolve-model.ts` `probeRoleHealth`, `fulcrum/model-client.ts` `fetchModelInfoRows`) read the hive's own router as down until HIVE-005 routes through this module."
  ],
  "scope_impact": [],
  "feedback": [
    "The verify command should name the host (`HOLO_HIVE_HOST=kamino PLATFORM_IT=1 pnpm vitest run ...`); without it a reviewer who does not export the variable gets the beforeAll refusal naming `HOLO_HIVE_HOST`, which reads like a defect in the test rather than missing setup.",
    "The CRITICAL CONSTRAINTS say `NEVER: ... return ... the router address or the port` while IMPLEMENTATION STEP 1 requires `readHiveRouter` to return `port`; say `no stdout, stderr, log or error text carries the address or the port` so the two do not contradict.",
    "`evidence.forms` includes `stdout`/`api_response` but the AC-1 command uses vitest's default reporter, which drops a passing test's console output; adding `--reporter=verbose` to the gate commands would make every receipt self-describing instead of forcing the implementer to append a second run.",
    "AC-1's positive example names one pool machine for the header, but the fixture has both pool machines serving `embed`, so the header legitimately maps to either; the requirement should say `maps to a member of node_set`, which is what the case asserts."
  ]
}
```
