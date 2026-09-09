# Task FIX-FUL-PLAT-028-1: Reconcile :4545 to the fleet-rendered router exposing canonical Fulcrum roles

> Sprint: [Sprint 04](./SPRINT.md)
> Status: ✅ Completed
> Commit: 843c73f059d9fb24c60bb74fe40c609727b9eb98
> Type: FIX / ENV
> Priority: P0
> Points: 3
> Assignee: devops-engineer
> Reviewer: mastra-reviewer
> Proposed By: kb-run-sprint driver (from FUL-PLAT-028 implementer blockers, probe-confirmed)
> Remediated By: devops-engineer
> TDD Mode: skipped
> RED_GREEN_REQUIRED: no

## What this does

Make the loopback router at `127.0.0.1:4545` a fleet-rendered, fleet-owned LiteLLM router whose
model groups include the canonical Fulcrum role names `divergent` and `convergent` (ADR-007/008),
backed by the real Fulcrum oMLX endpoints on inference1 + inference2, with the operator's legacy
LaunchAgent supervisor (`com.justnr.litellm-router`, `~/llm-router/config.yaml`) retired from :4545
so `fleet stop/start --only router` (the FUL-INFRA-012 lease fixture) is the one router writer.

## Why

FUL-PLAT-028's `runFulcrumModelCall` correctly sends the canonical role name as the router model
group and fails closed with `FULCRUM_MODEL_GROUP_MISSING` — but the live :4545 router (the
LaunchAgent legacy config) declares no `divergent`/`convergent` groups, so no Fulcrum ASSAY/CHALLENGE
call can ever succeed. ADR-007 requires the Fulcrum host's router to be the fleet's packaged router
on loopback with `node_set: ["inference1", "inference2"]`; ADR-008 fixes the live role names.
inference1 already serves the Fulcrum set (verified live: Muse-Glimmer-30B-4bit,
Qwen3-Embedding-0.6B-4bit-DWQ, Qwen3.8-27B-8bit at `http://inference1.tail011a51.ts.net:8003/v1`).
Additionally, the LaunchAgent's KeepAlive respawn races `fleet start` for :4545 — the exact
"competing router writer" FUL-INFRA-012's fixture fail-closes on — and binds `0.0.0.0` where
ADR-007 mandates loopback-only.

## Ground truth you must study first (do not guess)

- `~/models/fleet/` — the Virtual Device Fleet CLI (`cli.py`, `config/*.py`): how
  `fleet.<node>.json` role declarations render into the LiteLLM router config (`fleet render ...`),
  and how `fleet start/stop --only router` supervises it (receipts under `~/.fleet/.run/`).
- `~/models/.spec/prds/virtual-device-fleet/` — the fleet's own PRD; its rules for role
  declaration win inside that repo.
- `packages/platform/deploy/fleet/fulcrum-roles.json` (holocron) — the Fulcrum role expectations:
  divergent → Qwen3.8-27B-8bit, convergent → Muse-Glimmer-30B-4bit; nodes inference1/inference2.
- ADR-007/ADR-008 in `.spec/prds/fulcrum/09-technical-requirements/00-architecture-decisions.md`.

## How to verify

All of these must be true at the end, against the live steady state (no manual unloads, no leases held):

1. `fleet start --only router` (or the fleet's documented steady-state start) leaves :4545 serving;
   `GET http://127.0.0.1:4545/v1/model/info` lists model groups `divergent` AND `convergent`, each
   entry's concrete model backed by an inference1/inference2 `api_base`, plus the pre-existing coder
   roles (reviewer, implementer, orchestrator, qwen-coder, verifier, research, qwen3-embedding)
   still present.
2. A REAL one-token chat completion through group `divergent` and through group `convergent`
   succeeds and the response's `x-litellm-model-id` names the expected concrete model. (Loopback
   only; NEVER disconnect or alter any network setting.)
3. `launchctl print gui/501/com.justnr.litellm-router` shows the agent is NOT fighting fleet for
   :4545 (disabled or unloaded — preserve the plist file itself so the operator can restore it; do
   not delete operator config).
4. The FUL-INFRA-012 lease fixture path works without the ownership error:
   `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 router fixture restores its owned baseline"`
   completes its real stop→start→restore cycle (this is the first time it CAN go green in steady
   state) — or, if it still cannot for a reason you can prove, document exactly why.
5. The router binds loopback only (per ADR-007); if fleet's rendered router already enforces this,
   say so; do not widen any bind.

## Scope

- `/Users/justinrich/models/fleet/fleet.holocron.json` (and `fleet.inference1.json` /
  `fleet.inference2.json` ONLY if the fleet's own rules require the Fulcrum roles to be declared
  per-node)
- `/Users/justinrich/models/fleet/` rendered router output as produced by the fleet CLI (never
  hand-edit a rendered file when a render command exists)
- `~/Library/LaunchAgents/com.justnr.litellm-router.plist` (disable/bootout with the file
  preserved; NEVER delete it)
- `/Users/justinrich/Projects/holocron/tests/sprint-04/` — no edits; verification only
- Evidence artifacts under `.tmp/FIX-FUL-PLAT-028-1/cycle-1/` in the assigned holocron worktree

## Critical constraints

- NEVER edit model weights files, never restart inference backends (oMLX on the minis), never
  alter network settings, never disconnect anything. The minis are already provisioned and healthy.
- NEVER fake a router response or plant a static /model/info. The router must be the real LiteLLM
  process serving real backends.
- Preserve the operator's coder stack: after reconciliation, every pre-existing coder role must
  still serve a real completion through :4545 (spot-check at least reviewer, implementer, research).
- Commit config changes in the `~/models` repo (explicit paths only, on its current branch `main`;
  never push). Record the resulting models-repo commit SHA in your report.
- The role declarations must use the canonical names and basenames from
  `packages/platform/deploy/fleet/fulcrum-roles.json`; do NOT invent new role names or point
  Fulcrum roles at coder models (ADR-008 forbids the reverse mapping too).

## Acceptance criteria

### AC-1: Canonical Fulcrum groups live on the loopback fleet router [PRIMARY]

GIVEN: the fleet-rendered router running on loopback :4545 under fleet supervision.

WHEN: `GET /v1/model/info` is queried and a real completion is sent to group `divergent` and group
`convergent`.

THEN: both groups exist backed by inference1/inference2 api_bases; both completions succeed; the
response identity headers name concrete Fulcrum models; no coder role regressed.

### AC-2: One router writer

GIVEN: the box's steady state after this task.

WHEN: `fleet stop --only router` then `fleet start --only router` run (directly or via the
FUL-INFRA-012 lease fixture).

THEN: fleet's stop/start is the only writer of :4545 — no LaunchAgent respawn race, no stale
receipt, and the FUL-INFRA-012 AC-6 verify command's real stop→start→restore cycle completes.

## Dependencies

```json
{
  "depends_on": [],
  "blocks": []
}
```

## Amendments

### Amendment 1 (cycle 2): declarative ~/models commit deferred to operator action

- **Original criterion:** "Commit config changes in the ~/models repo (explicit paths only, on its current branch main; never push). Record the resulting models-repo commit SHA in your report."
- **Probe evidence:** ~/models `.githooks/pre-commit` runs `pytest -m "not live"` with zero tolerance. 7 failures, all proven pre-existing via `git stash` on the clean tree (stash `ac1da07a628ef4e5cd5b2b7d481ec2c099dec427`, tagged `FIX-FUL-PLAT-028-1-cycle2-preserve-foreign-wip`): six trace to the laptop's `omlx-research` (:8004) being down, which traces to a real, undeclared 173GB model directory (`GLM-5.3-Flash-MLX-oQ4-MTP`) sitting unlinked in `.farm/laptop/omlx-research/Vontra/` — real model data the implementer will not move or delete without the operator. The declarative change itself is complete and staged in ~/models (417 tests pass on the staged tree; fixtures regenerated; `fleet/fleet.holocron.json` + `fleet/fixtures/*` modified).
- **Replacement real criterion:** the live router serves the fleet-rendered config including canonical `divergent`/`convergent` groups (verifiable at any time via `GET 127.0.0.1:4545/v1/model/info` and real completions), and the declarative record sits staged in ~/models with this documented operator runbook: declare or relocate the Vontra model, `fleet start --only omlx-research`, then re-run `git commit` on the staged tree (no code change needed). The models-repo SHA lands when the operator unblocks the hook.
- **Never a mock:** nothing about this amendment fakes router behavior; the live service is the criterion.

### Assumption recorded (cycle 2)

CFG-012's declared inference1/inference2 pool for `implementer`/`orchestrator` is stale against the minis' live state (both minis now serve only the Fulcrum set + embeddings; ~2/3 of least-busy coder picks 404). Not rewritten here: it is a separately-tested cross-initiative contract (Virtual Device Fleet PRD, parallel sprint active) — the driver surfaces it to the operator in the sprint summary instead.
