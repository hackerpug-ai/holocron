# SPEC-REPAIR-FUL-INFRA-002-COMPOSE-SCOPE: Authorize the separate Fulcrum router Compose unit

> Status: Backlog
> Assignee: mastra-planner
> Reviewer: mastra-reviewer
> Priority: P0
> Type: SPEC-REPAIR
> Effort: S · 15 min
> Sprint: sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference
> Proposed By: mastra-planner
> Classification: task_contract_invalid
> TDD_MODE: skipped · RED_GREEN_REQUIRED: no
> Depends on: None
> Blocks: FUL-INFRA-002

## Outcome

Authorize `packages/platform/deploy/compose/fulcrum-router.compose.yaml` in FUL-INFRA-002 without changing its product requirements or prohibited boundaries.

**Success state:** FUL-INFRA-002 lists the omitted path once in its public Scope and once in its internal `writeAllowed` list. Every existing `writeProhibited` boundary remains exact, and the original five scenarios still pass canonical validation.

## Blocker Evidence

Classification: `task_contract_invalid`.

- Probe: `pnpm vitest run --project integration packages/platform/tests/integration/sprint29-compose-contract.test.ts -t 'IMP-AC-8 exact graph persistence migration'`
- Failure: `packages/platform/tests/integration/sprint29-compose-contract.test.ts:733: service_count expected 12, received 13`
- Conflict: defining `fulcrum-router` directly in `compose.yaml` adds a thirteenth raw service.
- Valid topology: `archive/kb-run-sprint/sprint-01/FUL-INFRA-002-pre-monorepo` preserves the twelve-service source graph by including `packages/platform/deploy/compose/fulcrum-router.compose.yaml`.
- Invalid contract: that include path was omitted from FUL-INFRA-002's Scope and `writeAllowed` lists, so the valid topology was write-prohibited.

## Critical Constraints

**MUST**

- Add only `packages/platform/deploy/compose/fulcrum-router.compose.yaml` to FUL-INFRA-002's public Scope and internal `writeAllowed` lists.
- Preserve every existing FUL-INFRA-002 `writeProhibited` entry exactly.
- Keep FUL-INFRA-002's embedded REQUIREMENT-CONTRACT unchanged and scenario-valid.

**NEVER**

- Never change product code, tests, evidence, sprint status, ROADMAP.md, SPRINT.md, or another task.
- Never weaken `packages/platform/deploy/compose/router.compose.yaml`, mission, research, fleet, database, `.spec/**`, or unlisted-file prohibitions.

## Acceptance Criteria

### AC-1 — The separate Compose unit is authorized without weakening any prohibited boundary

- **GIVEN** the exact twelve-service topology gate fails with `service_count expected 12, received 13` when the Fulcrum router is defined directly in `compose.yaml`, while the archived valid topology uses a separate include file omitted from the task's authorization lists.
- **WHEN** FUL-INFRA-002's public Scope and internal `writeAllowed` list are repaired.
- **THEN** `packages/platform/deploy/compose/fulcrum-router.compose.yaml` appears exactly once in each authorization list, every prior `writeProhibited` boundary remains exact, and the original five scenarios still pass canonical validation.
- **Verify:** `target=.spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/FUL-INFRA-002-embed-the-fulcrum-litellm-router-in-the-platform-image.md; python3 -c 'import json,re,subprocess,sys; t=open(sys.argv[1],encoding="utf-8").read(); new="packages/platform/deploy/compose/fulcrum-router.compose.yaml"; scope=[x[2:] for x in re.search(r"^## Scope\n\n(.*?)\n\n<details>",t,re.M|re.S).group(1).splitlines() if x.startswith("- ")]; allowed=[x[2:] for x in re.search(r"^writeAllowed:\n(.*?)\n\nwriteProhibited:",t,re.M|re.S).group(1).splitlines() if x.startswith("- ")]; prohibited=[x[2:] for x in re.search(r"^writeProhibited:\n(.*?)\n\n-+\nCODE PATTERN",t,re.M|re.S).group(1).splitlines() if x.startswith("- ")]; assert scope==["packages/platform/deploy/compose/fulcrum-router.config.yaml",new,"packages/platform/deploy/compose/compose.yaml","packages/platform/deploy/compose/compose.dev.yaml","packages/platform/deploy/compose/image-lock.json","packages/platform/Dockerfile","packages/platform/src/inference/fulcrum-router.ts","packages/platform/src/cli/commands/fulcrum-router-check.ts","packages/platform/src/cli/holo.ts","packages/platform/tests/integration/fulcrum-router-image.test.ts"]; assert allowed==scope; assert prohibited==["packages/platform/deploy/compose/router.compose.yaml — the coder router on :4545 stays untouched","packages/platform/src/mission/** — FUL-PLAT-005 owns the mission contract in this same wave","packages/platform/src/research/** — FUL-PLAT-002 owns admission in this same wave","packages/platform/deploy/fleet/** — FUL-INFRA-001 owns the role expectation file","packages/platform/src/db/** — FUL-PLAT-001 owns the ledger",".spec/** — the orchestrator owns sprint artifacts","Any file not listed in write_allowed","Any file not explicitly listed above"]; assert t.count(new)==2; end="--"+">"; marker="<!-- REQUIREMENT-CONTRACT v1 "+end; ms=re.findall(re.escape(marker)+r"\s*<!--\s*(\{.*?\})\s*"+re.escape(end),t,re.S); assert len(ms)==1 and t.count(end)==2; c=json.loads(ms[0]); v=subprocess.run(["python3","/Users/justinrich/Projects/brain/tools/validate-scenario/validate_scenario.py"],input=json.dumps(c).encode(),stdout=subprocess.PIPE,stderr=subprocess.PIPE); assert v.returncode==0,(v.stdout+v.stderr).decode(); assert json.loads(v.stdout)=={"ok":True,"scenario_count":5,"violations":[]}; print("classification=task_contract_invalid scope_count=10 write_allowed_count=10 write_prohibited_count=8 target_scenarios=5")' "$target"`
- **Tier:** unit · **Service:** FUL-INFRA-002 task-contract parser + canonical Scenario Contract validator · **Flow:** sprint governance
- **Scenario:** topology `single-node` · evidence `stdout` · negative control: missing include authorization, broadened prohibited scope, or invalid original scenarios

## Test Criteria

### TC-1 — The learned repair task is parseable and records the exact ownership and dependency contract

- **GIVEN** this file records one bounded task-contract repair.
- **WHEN** its metadata and embedded REQUIREMENT-CONTRACT are parsed.
- **THEN** classification is `task_contract_invalid`, implementer is `mastra-planner`, reviewer is `mastra-reviewer`, TDD is skipped, dependency is `None`, FUL-INFRA-002 is unblocked, and the contract has exactly AC-1 and TC-1.
- **Verify:** `repair=.spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/SPEC-REPAIR-FUL-INFRA-002-COMPOSE-SCOPE.md; python3 -c 'import json,re,subprocess,sys; t=open(sys.argv[1],encoding="utf-8").read(); required=["> Assignee: mastra-planner","> Reviewer: mastra-reviewer","> Classification: task_contract_invalid","> TDD_MODE: skipped · RED_GREEN_REQUIRED: no","> Depends on: None","> Blocks: FUL-INFRA-002"]; assert not [x for x in required if x not in t]; end="--"+">"; marker="<!-- REQUIREMENT-CONTRACT v1 "+end; ms=re.findall(re.escape(marker)+r"\s*<!--\s*(\{.*?\})\s*"+re.escape(end),t,re.S); assert len(ms)==1 and t.count(end)==2; c=json.loads(ms[0]); assert c["task_id"]=="SPEC-REPAIR-FUL-INFRA-002-COMPOSE-SCOPE" and c["tdd_mode"]=="skipped"; assert c["verification_policy"]=={"requires_tests":True,"requires_red_evidence":False,"requires_seeded_evidence":False,"tdd_lineage_required":False}; assert [r["id"] for r in c["requirements"]]==["AC-1","TC-1"]; [subprocess.run(["bash","-n","-c",r["verify"]],check=True) for r in c["requirements"]]; print(json.dumps(c))' "$repair" | python3 /Users/justinrich/Projects/brain/tools/validate-scenario/validate_scenario.py`
- **Tier:** unit · **Service:** REQUIREMENT-CONTRACT parser + canonical Scenario Contract validator · **Flow:** sprint governance

## Fixtures

**`conflicting-fulcrum-compose-scope`** — The valid separate Compose unit is outside FUL-INFRA-002's current write authorization. _(seed: cli)_

- `probe_command=pnpm vitest run --project integration packages/platform/tests/integration/sprint29-compose-contract.test.ts -t 'IMP-AC-8 exact graph persistence migration'`
- `failure_location=packages/platform/tests/integration/sprint29-compose-contract.test.ts:733`
- `observed=service_count expected 12, received 13`
- `valid_topology=compose.yaml includes fulcrum-router.compose.yaml while retaining twelve raw services`

## Guardrails

**WRITE-ALLOWED**

- .spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/SPEC-REPAIR-FUL-INFRA-002-COMPOSE-SCOPE.md
- .spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/FUL-INFRA-002-embed-the-fulcrum-litellm-router-in-the-platform-image.md

**WRITE-PROHIBITED**

- Every other repository path.
- All product code, tests, evidence, `.kb-run-sprint/state.json`, ROADMAP.md, SPRINT.md, credentials, services, containers, hosts, and network configuration.

## Verification Gates

1. **Target task contract:** Run AC-1's exact verifier. Expected: `classification=task_contract_invalid scope_count=10 write_allowed_count=10 write_prohibited_count=8 target_scenarios=5`.
2. **Repair extraction and scenario:** Run TC-1's exact verifier. Expected: `ok=true`, `scenario_count=1`, zero violations.
3. **Planning-only scope:** `git diff --name-only HEAD`. Expected: exactly the two WRITE-ALLOWED planning files.

## Agent Assignment

- **Implementer:** mastra-planner — owns the bounded task-contract correction.
- **Reviewer:** mastra-reviewer — verifies the authorization is necessary, minimal, and does not weaken prohibited boundaries.

## Dependencies

- **Depends on:** None.
- **Unblocks:** FUL-INFRA-002 implementation and review.

## Verification Policy

- TDD mode: skipped.
- Tests required: yes, deterministic contract and canonical scenario validation.
- RED evidence required: no.
- Seeded evidence required: no; FUL-INFRA-002 retains its real-service seeded-evidence requirement.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "SPEC-REPAIR-FUL-INFRA-002-COMPOSE-SCOPE",
  "tdd_mode": "skipped",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": false,
    "requires_seeded_evidence": false,
    "tdd_lineage_required": false
  },
  "fixtures": {
    "conflicting-fulcrum-compose-scope": {
      "description": "The exact twelve-service topology gate rejects a direct thirteenth fulcrum-router service, while the valid separate Compose unit is omitted from FUL-INFRA-002 write authorization.",
      "seed_method": "cli",
      "records": [
        "probe_command=pnpm vitest run --project integration packages/platform/tests/integration/sprint29-compose-contract.test.ts -t 'IMP-AC-8 exact graph persistence migration'",
        "failure_location=packages/platform/tests/integration/sprint29-compose-contract.test.ts:733",
        "observed=service_count expected 12, received 13",
        "valid_topology=compose.yaml includes fulcrum-router.compose.yaml while retaining twelve raw services"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the exact twelve-service topology gate rejects a direct thirteenth service and the valid separate Compose unit is omitted from FUL-INFRA-002 write authorization WHEN the task contract is repaired THEN fulcrum-router.compose.yaml appears exactly once in public Scope and once in internal writeAllowed, every writeProhibited boundary remains exact, and all five original scenarios remain valid.",
      "verify": "target=.spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/FUL-INFRA-002-embed-the-fulcrum-litellm-router-in-the-platform-image.md; python3 -c 'import json,re,subprocess,sys; t=open(sys.argv[1],encoding=\"utf-8\").read(); new=\"packages/platform/deploy/compose/fulcrum-router.compose.yaml\"; scope=[x[2:] for x in re.search(r\"^## Scope\\n\\n(.*?)\\n\\n<details>\",t,re.M|re.S).group(1).splitlines() if x.startswith(\"- \")]; allowed=[x[2:] for x in re.search(r\"^writeAllowed:\\n(.*?)\\n\\nwriteProhibited:\",t,re.M|re.S).group(1).splitlines() if x.startswith(\"- \")]; prohibited=[x[2:] for x in re.search(r\"^writeProhibited:\\n(.*?)\\n\\n-+\\nCODE PATTERN\",t,re.M|re.S).group(1).splitlines() if x.startswith(\"- \")]; assert scope==[\"packages/platform/deploy/compose/fulcrum-router.config.yaml\",new,\"packages/platform/deploy/compose/compose.yaml\",\"packages/platform/deploy/compose/compose.dev.yaml\",\"packages/platform/deploy/compose/image-lock.json\",\"packages/platform/Dockerfile\",\"packages/platform/src/inference/fulcrum-router.ts\",\"packages/platform/src/cli/commands/fulcrum-router-check.ts\",\"packages/platform/src/cli/holo.ts\",\"packages/platform/tests/integration/fulcrum-router-image.test.ts\"]; assert allowed==scope; assert prohibited==[\"packages/platform/deploy/compose/router.compose.yaml — the coder router on :4545 stays untouched\",\"packages/platform/src/mission/** — FUL-PLAT-005 owns the mission contract in this same wave\",\"packages/platform/src/research/** — FUL-PLAT-002 owns admission in this same wave\",\"packages/platform/deploy/fleet/** — FUL-INFRA-001 owns the role expectation file\",\"packages/platform/src/db/** — FUL-PLAT-001 owns the ledger\",\".spec/** — the orchestrator owns sprint artifacts\",\"Any file not listed in write_allowed\",\"Any file not explicitly listed above\"]; assert t.count(new)==2; end=\"--\"+\">\"; marker=\"<!-- REQUIREMENT-CONTRACT v1 \"+end; ms=re.findall(re.escape(marker)+r\"\\s*<!--\\s*(\\{.*?\\})\\s*\"+re.escape(end),t,re.S); assert len(ms)==1 and t.count(end)==2; c=json.loads(ms[0]); v=subprocess.run([\"python3\",\"/Users/justinrich/Projects/brain/tools/validate-scenario/validate_scenario.py\"],input=json.dumps(c).encode(),stdout=subprocess.PIPE,stderr=subprocess.PIPE); assert v.returncode==0,(v.stdout+v.stderr).decode(); assert json.loads(v.stdout)=={\"ok\":True,\"scenario_count\":5,\"violations\":[]}; print(\"classification=task_contract_invalid scope_count=10 write_allowed_count=10 write_prohibited_count=8 target_scenarios=5\")' \"$target\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "SPEC-REPAIR-FUL-INFRA-002-COMPOSE-SCOPE/AC-1",
        "primary": true,
        "tier": "visible",
        "test_tier": "unit",
        "unit_test_justified": true,
        "verification_service": "FUL-INFRA-002 task-contract parser plus canonical Scenario Contract validator",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the separate Compose unit remains omitted from either authorization list",
            "a writeProhibited boundary is removed or changed",
            "the original FUL-INFRA-002 scenario contract becomes invalid"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "conflicting-fulcrum-compose-scope",
            "action": {
              "actor": "mastra-planner",
              "steps": [
                "add the omitted separate Compose path to FUL-INFRA-002 public Scope",
                "add the same path to FUL-INFRA-002 internal writeAllowed",
                "compare every writeProhibited entry with the original contract",
                "run canonical validation over the unchanged FUL-INFRA-002 REQUIREMENT-CONTRACT"
              ]
            },
            "end_state": {
              "must_observe": [
                "classification literal == task_contract_invalid",
                "scope_count=10",
                "write_allowed_count=10",
                "write_prohibited_count=8",
                "target_scenarios=5"
              ],
              "must_not_observe": [
                "authorization lists are empty (0 paths)",
                "service_count expected 12, received 13 is accepted as a valid implementation topology",
                "the coder router, mission, research, fleet, database, .spec, or unlisted-file boundary is removed",
                "a product file is changed by this repair"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The learned repair task is uniquely extractable, shell-valid, scenario-valid, and records exact specialist ownership, TDD mode, classification, no dependency, and FUL-INFRA-002 as the unblocked task.",
      "maps_to_ac": "AC-1",
      "verify": "repair=.spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/SPEC-REPAIR-FUL-INFRA-002-COMPOSE-SCOPE.md; python3 -c 'import json,re,subprocess,sys; t=open(sys.argv[1],encoding=\"utf-8\").read(); required=[\"> Assignee: mastra-planner\",\"> Reviewer: mastra-reviewer\",\"> Classification: task_contract_invalid\",\"> TDD_MODE: skipped · RED_GREEN_REQUIRED: no\",\"> Depends on: None\",\"> Blocks: FUL-INFRA-002\"]; assert not [x for x in required if x not in t]; end=\"--\"+\">\"; marker=\"<!-- REQUIREMENT-CONTRACT v1 \"+end; ms=re.findall(re.escape(marker)+r\"\\s*<!--\\s*(\\{.*?\\})\\s*\"+re.escape(end),t,re.S); assert len(ms)==1 and t.count(end)==2; c=json.loads(ms[0]); assert c[\"task_id\"]==\"SPEC-REPAIR-FUL-INFRA-002-COMPOSE-SCOPE\" and c[\"tdd_mode\"]==\"skipped\"; assert c[\"verification_policy\"]=={\"requires_tests\":True,\"requires_red_evidence\":False,\"requires_seeded_evidence\":False,\"tdd_lineage_required\":False}; assert [r[\"id\"] for r in c[\"requirements\"]]==[\"AC-1\",\"TC-1\"]; [subprocess.run([\"bash\",\"-n\",\"-c\",r[\"verify\"]],check=True) for r in c[\"requirements\"]]; print(json.dumps(c))' \"$repair\" | python3 /Users/justinrich/Projects/brain/tools/validate-scenario/validate_scenario.py"
    }
  ]
}
-->
