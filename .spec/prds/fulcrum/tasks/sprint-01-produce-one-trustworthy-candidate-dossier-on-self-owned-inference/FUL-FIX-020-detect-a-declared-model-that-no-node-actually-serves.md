# FUL-FIX-020: Detect a declared model that no node actually serves

> Status: ✅ Completed
> Cycle: 1
> Commit: 954cafa8b16d4fb1b29492743ca4649b6f5adbbe
> Reviewer: mastra-reviewer
> Completed: 2026-09-03T02:00:29Z
> Assignee: devops-engineer
> Priority: P0
> Sprint: sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference

--------------------------------------------------------------------------------
TASK METADATA
--------------------------------------------------------------------------------

TASK ID:              FUL-FIX-020
TYPE:                 FEATURE
POINTS:               5
WAVE:                 R1-detection
PROPOSED BY:          devops-engineer
TDD_MODE:             red_first
RED_GREEN_REQUIRED:   yes
SEEDED_EVIDENCE:      required

> WAVE NOTE: R1-detection runs ALONE. It is the only task in its wave writing packages/platform/src/cli/holo.ts, which FUL-INFRA-001 (remediation), FUL-INFRA-002, FUL-INFRA-003 and FUL-PLAT-012 also claim. Sequence R1 before or after those, never concurrent.

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

`holo fleet:backend-check --json` names every declared model/node pair the named node does not serve, and every manifest role whose router deployment rows are unhealthy, and exits non-zero.

--------------------------------------------------------------------------------
WHY
--------------------------------------------------------------------------------

Nothing in this sprint can detect that a provisioning action removed the backend a platform router depends on. FUL-INFRA-001's writeProhibited list protected router.compose.yaml the FILE; the BACKEND it points at was removed and no oracle noticed. Live-verified 2026-09-02: GET http://127.0.0.1:4545/v1/models returns 200 listing 11 model NAMES while /health on the same router reports healthy_count=7 unhealthy_count=10 with six rows failing litellm.NotFoundError for Qwen3.6-35B-A3B-MLX-8bit — and neither mini serves that id. A 200 from a router is not evidence a backend serves the model.

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- MUST read declarations from the real checked-in files — the `model_list` inside `packages/platform/deploy/compose/router.compose.yaml`'s `configs.router-config.content`, and the roles map in `packages/platform/fleet/manifest.json`. NEVER hardcode a second vocabulary; a hardcoded expectation is the self-referential oracle this sprint's review named.
- MUST take a row-bound declaration's verdict from that node's OWN `:8003/v1/models`, and a router-bound role's verdict from `GET /health` per-row `healthy_endpoints`/`unhealthy_endpoints` membership plus the row's error string. NEVER take any verdict from the router's `/v1/models` alias list — live 2026-09-02 it returned 200 listing 11 names while 10 of 17 deployments were unhealthy.
- NEVER write to `router.compose.yaml` or `fleet/manifest.json`. This task READS them. Editing a declaration to make the check green destroys the record of what the platform expects; restoring a stranded backend is an operator action (ops_runbook), not a spec edit.
- NEVER stop, restart, `pkill`, or reconfigure oMLX on any mini, and NEVER change a network setting, disable Wi-Fi/Tailscale, or touch an interface. Every probe is a read-only GET. Blast radius: zero.
- STRICTLY keep writes inside write_allowed. `deploy/fleet/**` and `src/fleet/fulcrum-role-readiness.ts` belong to FUL-INFRA-001; `src/inference/resolve-model.ts` belongs to FUL-PLAT-007.

--------------------------------------------------------------------------------
GUARDRAILS
--------------------------------------------------------------------------------

**WRITE-ALLOWED**
- packages/platform/src/fleet/backend-reachability.ts (NEW)
- packages/platform/src/cli/commands/fleet-backend-check.ts (NEW)
- packages/platform/src/cli/holo.ts (MODIFY — register `fleet:backend-check` only)
- packages/platform/tests/integration/fleet-backend-reachability.test.ts (NEW)
- packages/platform/tests/fixtures/fleet/stranded-router.config.yaml (NEW)
- packages/platform/tests/fixtures/fleet/unreachable-node-router.config.yaml (NEW)
- packages/platform/tests/fixtures/fleet/ghost-role-manifest.json (NEW)

**WRITE-PROHIBITED**
- packages/platform/deploy/compose/router.compose.yaml — READ ONLY; it is the declaration under test
- packages/platform/fleet/manifest.json — READ ONLY, and unowned by any task in this sprint
- packages/platform/src/inference/resolve-model.ts — FUL-PLAT-007 owns it
- packages/platform/deploy/fleet/** — FUL-INFRA-001 owns the provisioner and role expectation file
- packages/platform/src/fleet/fulcrum-role-readiness.ts — FUL-INFRA-001 owns it
- packages/platform/src/db/** — FUL-PLAT-001 owns the ledger
- .spec/** — the orchestrator owns sprint artifacts
- Any file not explicitly listed in write_allowed

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

- [ ] AC-1: 
- [ ] AC-2: 
- [ ] AC-3: 
- [ ] AC-4: 
- [ ] AC-5: 
- [ ] pnpm test:integration passes + pnpm tsgo --noEmit clean
- [ ] Only writeAllowed files modified (git diff --name-only)

AC-1: 

  TEST_TIER:            integration
  VERIFICATION_SERVICE: oMLX 0.5.7 on inference1 and inference2 (:8003) over Tailscale
  TDD_STATE:            none
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fleet-backend-reachability.test.ts -t 'AC-1'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         multi-node
    SERVICE:          oMLX 0.5.7 on inference1 and inference2 (:8003) over Tailscale
    NEGATIVE_CONTROL: the check reads the router aggregated /v1/models instead of each declared node own endpoint; the served set is a hardcoded constant rather than two real per-node HTTP responses; only the first node is probed and the second real node is assumed; the declaration list is a stubbed literal instead of a parse of the real config file
    EVIDENCE:         stdout (required_capture=True)
    CASES:
      - START_REF: stranded_router_fixture
        ACTOR:     cli_user
        STEP:      run holo fleet:backend-check --config packages/platform/tests/fixtures/fleet/stranded-router.config.yaml --json which issues one GET to each mini :8003/v1/models
        MUST_OBSERVE:     `declared_pairs=4 served_pairs=2 stranded_pairs=2`
        MUST_OBSERVE:     `stranded: Qwen3.9-999B-NOT-SERVED@inference1`
        MUST_OBSERVE:     `stranded: Qwen3.9-999B-NOT-SERVED@inference2`
        MUST_OBSERVE:     `served: Qwen3.8-27B-8bit@inference1`
        MUST_OBSERVE:     `exit=1`
        MUST_NOT_OBSERVE: `stranded_pairs=0`
        MUST_NOT_OBSERVE: `declared_pairs=0`
        MUST_NOT_OBSERVE: `served_pairs=0`
        MUST_NOT_OBSERVE: `exit=0`
        MUST_NOT_OBSERVE: an empty data array from either node /v1/models response

AC-2: 

  TEST_TIER:            integration
  VERIFICATION_SERVICE: Real repository worktree + oMLX 0.5.7 on inference1 and inference2 (:8003)
  TDD_STATE:            none
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fleet-backend-reachability.test.ts -t 'AC-2'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         multi-node
    SERVICE:          Real repository worktree + oMLX 0.5.7 on inference1 and inference2 (:8003)
    NEGATIVE_CONTROL: the parser globs a path that does not exist so the declaration tally is empty; the model_list is read from a stubbed constant rather than the real configs.router-config.content block; the verdict is taken from the router aggregated alias list which is static with respect to backend health; one node response is fetched and the other node verdict is copied from it
    EVIDENCE:         stdout (required_capture=True)
    CASES:
      - START_REF: live_platform_router_config
        ACTOR:     cli_user
        STEP:      run holo fleet:backend-check --json with no config override
        STEP:      print the declared-pair table it emits
        MUST_OBSERVE:     `declared_pairs=8 nodes=inference1,inference2 verdict_source=per_node_v1_models`
        MUST_OBSERVE:     `declared_models=Qwen3-Embedding-0.6B-4bit-DWQ,Qwen3.6-35B-A3B-MLX-8bit`
        MUST_OBSERVE:     declared_rows_naming_Qwen3.6-35B-A3B-MLX-8bit=6
        MUST_OBSERVE:     `config_source=packages/platform/deploy/compose/router.compose.yaml`
        MUST_NOT_OBSERVE: `declared_pairs=0`
        MUST_NOT_OBSERVE: `declared_models=`
        MUST_NOT_OBSERVE: `verdict_source=router_v1_models`
        MUST_NOT_OBSERVE: `nodes=inference1 alone`
        MUST_NOT_OBSERVE: an empty declared-pair table

AC-3: 

  TEST_TIER:            integration
  VERIFICATION_SERVICE: LiteLLM router /health on 127.0.0.1:4545 + the checked-in fleet role manifest
  TDD_STATE:            none
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fleet-backend-reachability.test.ts -t 'AC-3'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          LiteLLM router /health on 127.0.0.1:4545 + the checked-in fleet role manifest
    NEGATIVE_CONTROL: the role verdict is taken from GET /v1/models which lists every alias at 200 regardless of backend health; a role is judged healthy because the router answered 200 without matching its modelRevision against any deployment row; a stranded role is reported with no error string; the manifest role list is a hardcoded array rather than a read of the real file; a role whose model appears in neither endpoint list is silently defaulted to healthy
    EVIDENCE:         api_response (required_capture=True)
    CASES:
      - START_REF: ghost_role_manifest_fixture
        ACTOR:     cli_user
        STEP:      run holo fleet:backend-check --manifest packages/platform/tests/fixtures/fleet/ghost-role-manifest.json --json against the live router /health
        MUST_OBSERVE:     `roles_checked=1 undeclared_roles=1 verdict_source=health_endpoint_rows`
        MUST_OBSERVE:     `ghost: no deployment row in healthy_endpoints or unhealthy_endpoints for Qwen3.9-999B-NOT-SERVED`
        MUST_OBSERVE:     `exit=1`
        MUST_NOT_OBSERVE: `undeclared_roles=0`
        MUST_NOT_OBSERVE: `roles_checked=0`
        MUST_NOT_OBSERVE: `verdict_source=models_list`
        MUST_NOT_OBSERVE: `exit=0`
        MUST_NOT_OBSERVE: a ghost verdict of healthy
      - START_REF: live_platform_router_config
        ACTOR:     cli_user
        STEP:      run holo fleet:backend-check --json against the real fleet/manifest.json and the live router
        STEP:      print the per-role table including each matched deployment row and any error string
        MUST_OBSERVE:     `roles_checked=6 verdict_source=health_endpoint_rows`
        MUST_OBSERVE:     `roles=convergent,divergent,embed,judge,rerank,synthesis`
        MUST_OBSERVE:     a non-empty matched `model` string on every role verdict
        MUST_OBSERVE:     `health_source=http://127.0.0.1:4545/health`
        MUST_NOT_OBSERVE: `roles_checked=0`
        MUST_NOT_OBSERVE: `verdict_source=models_list`
        MUST_NOT_OBSERVE: `health_source=http://127.0.0.1:4545/v1/models`
        MUST_NOT_OBSERVE: a stranded role verdict with an empty error string
        MUST_NOT_OBSERVE: an empty per-role table

AC-4: 

  TEST_TIER:            integration
  VERIFICATION_SERVICE: oMLX 0.5.7 on inference2 (:8003 live, :8013 no listener) over Tailscale
  TDD_STATE:            none
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fleet-backend-reachability.test.ts -t 'AC-4'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             holdout
    TOPOLOGY:         multi-node
    SERVICE:          oMLX 0.5.7 on inference2 (:8003 live, :8013 no listener) over Tailscale
    NEGATIVE_CONTROL: a connection error is swallowed and the pair defaults to served; a connection error is folded into the stranded tally; the endpoint response is mocked so the transport error never occurs; the reachable row is assumed rather than probed
    EVIDENCE:         stdout (required_capture=True)
    CASES:
      - START_REF: unreachable_node_fixture
        ACTOR:     cli_user
        STEP:      run holo fleet:backend-check --config packages/platform/tests/fixtures/fleet/unreachable-node-router.config.yaml --json — no process started or stopped
        MUST_OBSERVE:     `unreachable_pairs=1 served_pairs=1 stranded_pairs=0`
        MUST_OBSERVE:     `unreachable: Qwen3.8-27B-8bit@inference2:8013`
        MUST_OBSERVE:     a non-empty transport error string on the :8013 row
        MUST_OBSERVE:     `served: Qwen3.8-27B-8bit@inference2:8003`
        MUST_OBSERVE:     `exit=1`
        MUST_NOT_OBSERVE: `unreachable_pairs=0`
        MUST_NOT_OBSERVE: `served_pairs=2`
        MUST_NOT_OBSERVE: `stranded_pairs=1 for the :8013 row`
        MUST_NOT_OBSERVE: `exit=0`
        MUST_NOT_OBSERVE: an empty error string on an unreachable row

AC-5: 

  TEST_TIER:            integration
  VERIFICATION_SERVICE: Real vitest integration project resolver on the repository worktree
  TDD_STATE:            none
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fleet-backend-reachability.test.ts -t 'AC-5'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          Real vitest integration project resolver on the repository worktree
    NEGATIVE_CONTROL: the suite guards with an `it.skip` that stands in as a stub for the assertion body, so the executed assertion set is empty and the runner still exits 0; the anti-skip helper is imported but the call is omitted by an early return, making the guard a no-op and leaving the run summary unchanged from the skipped baseline `Tests 5 skipped (5)`; the guard is a console warning with the throw removed, so the exit code is a hardcoded 0 and no failing test is recorded
    EVIDENCE:         stdout (required_capture=True)
    CASES:
      - START_REF: no_live_env
        ACTOR:     cli_user
        STEP:      run env -u PLATFORM_IT pnpm vitest run --project integration packages/platform/tests/integration/fleet-backend-reachability.test.ts
        MUST_OBSERVE:     `refusing skip-to-green`
        MUST_OBSERVE:     `PLATFORM_IT=1 required`
        MUST_OBSERVE:     `exit=1`
        MUST_NOT_OBSERVE: `Tests 5 skipped (5)`
        MUST_NOT_OBSERVE: the word skipped anywhere in the run summary
        MUST_NOT_OBSERVE: `exit=0`

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

- `packages/platform/src/fleet/fulcrum-role-readiness.ts` lines 120-210 — [PRIMARY PATTERN] per-node probe + expectations-from-manifest-only comparison. Imitate the shape; do NOT imitate coder_basenames_served (:208) or resident_gb (:198-201).
- `packages/platform/src/cli/commands/fulcrum-substrate-check.ts` lines 1-120 — closest existing CLI command shape: JSON stdout, fail-closed exit codes
- `packages/platform/deploy/compose/router.compose.yaml` lines 42-100 — the exact configs.router-config.content.model_list shape to parse
- `packages/platform/fleet/manifest.json` lines 1-30 — the role shape: endpoint, litellmModelId, modelRevision, healthProbe
- `packages/platform/tests/integration/fulcrum-substrate-roles.test.ts` lines 1-120 — real-node integration patterns — and the itLive skip-gate at :82-85 that AC-5 exists to prevent repeating

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- Depends on: None
- Blocks: FUL-FIX-021

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-FIX-020",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "stranded_router_fixture": {
      "description": "Real LiteLLM-shaped router config declaring 4 rows across the two live minis: 2 for a basename no node serves, 2 for a basename both serve.",
      "seed_method": "cli",
      "records": [
        "packages/platform/tests/fixtures/fleet/stranded-router.config.yaml exists on disk",
        "rows 1-2: model=openai/Qwen3.9-999B-NOT-SERVED at inference1 and inference2 :8003/v1",
        "rows 3-4: model=openai/Qwen3.8-27B-8bit at inference1 and inference2 :8003/v1",
        "both minis are live and serving on :8003 \u2014 read-only precondition"
      ]
    },
    "ghost_role_manifest_fixture": {
      "description": "Real fleet-manifest-shaped file with one role whose modelRevision appears in no router deployment row.",
      "seed_method": "cli",
      "records": [
        "packages/platform/tests/fixtures/fleet/ghost-role-manifest.json exists on disk",
        "declares 1 role named ghost with endpoint http://127.0.0.1:4545 and modelRevision Qwen3.9-999B-NOT-SERVED",
        "the live router at :4545 answers /health"
      ]
    },
    "live_platform_router_config": {
      "description": "The checked-in platform router declaration and fleet manifest, unmodified, with both minis live.",
      "seed_method": "cli",
      "records": [
        "router.compose.yaml declares 8 model_list rows across 4 model_names",
        "6 of those 8 rows name openai/Qwen3.6-35B-A3B-MLX-8bit; 2 name openai/Qwen3-Embedding-0.6B-4bit-DWQ",
        "every row api_base is inference1 or inference2 .tail011a51.ts.net:8003/v1",
        "fleet/manifest.json declares exactly 6 roles: divergent, convergent, judge, embed, rerank, synthesis",
        "the live router at :4545 answers /health"
      ]
    },
    "unreachable_node_fixture": {
      "description": "Real router config declaring one row at a port on inference2 where nothing listens, plus one at live :8003 as paired positive control.",
      "seed_method": "cli",
      "records": [
        "packages/platform/tests/fixtures/fleet/unreachable-node-router.config.yaml exists on disk",
        "row 1: model=openai/Qwen3.8-27B-8bit at inference2:8013/v1 \u2014 no listener",
        "row 2: model=openai/Qwen3.8-27B-8bit at inference2:8003/v1 \u2014 live",
        "no process is started or stopped on any node"
      ]
    },
    "no_live_env": {
      "description": "The repository worktree with PLATFORM_IT unset \u2014 the default pre-commit environment.",
      "seed_method": "cli",
      "records": [
        "PLATFORM_IT is not set in the environment",
        "packages/platform/tests/integration/fleet-backend-reachability.test.ts exists"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "scenario": {
        "tier": "visible",
        "topology": "multi-node",
        "test_tier": "integration",
        "verification_service": "oMLX 0.5.7 on inference1 and inference2 (:8003) over Tailscale",
        "negative_control": {
          "would_fail_if": [
            "the check reads the router aggregated /v1/models instead of each declared node own endpoint",
            "the served set is a hardcoded constant rather than two real per-node HTTP responses",
            "only the first node is probed and the second real node is assumed",
            "the declaration list is a stubbed literal instead of a parse of the real config file"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "stranded_router_fixture",
            "action": {
              "actor": "cli_user",
              "steps": [
                "run holo fleet:backend-check --config packages/platform/tests/fixtures/fleet/stranded-router.config.yaml --json which issues one GET to each mini :8003/v1/models"
              ]
            },
            "end_state": {
              "must_observe": [
                "`declared_pairs=4 served_pairs=2 stranded_pairs=2`",
                "`stranded: Qwen3.9-999B-NOT-SERVED@inference1`",
                "`stranded: Qwen3.9-999B-NOT-SERVED@inference2`",
                "`served: Qwen3.8-27B-8bit@inference1`",
                "`exit=1`"
              ],
              "must_not_observe": [
                "`stranded_pairs=0`",
                "`declared_pairs=0`",
                "`served_pairs=0`",
                "`exit=0`",
                "an empty data array from either node /v1/models response"
              ]
            }
          }
        ]
      },
      "type": "acceptance_criterion",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fleet-backend-reachability.test.ts -t 'AC-1'"
    },
    {
      "id": "AC-2",
      "scenario": {
        "tier": "visible",
        "topology": "multi-node",
        "test_tier": "integration",
        "verification_service": "Real repository worktree + oMLX 0.5.7 on inference1 and inference2 (:8003)",
        "negative_control": {
          "would_fail_if": [
            "the parser globs a path that does not exist so the declaration tally is empty",
            "the model_list is read from a stubbed constant rather than the real configs.router-config.content block",
            "the verdict is taken from the router aggregated alias list which is static with respect to backend health",
            "one node response is fetched and the other node verdict is copied from it"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "live_platform_router_config",
            "action": {
              "actor": "cli_user",
              "steps": [
                "run holo fleet:backend-check --json with no config override",
                "print the declared-pair table it emits"
              ]
            },
            "end_state": {
              "must_observe": [
                "`declared_pairs=8 nodes=inference1,inference2 verdict_source=per_node_v1_models`",
                "`declared_models=Qwen3-Embedding-0.6B-4bit-DWQ,Qwen3.6-35B-A3B-MLX-8bit`",
                "declared_rows_naming_Qwen3.6-35B-A3B-MLX-8bit=6",
                "`config_source=packages/platform/deploy/compose/router.compose.yaml`"
              ],
              "must_not_observe": [
                "`declared_pairs=0`",
                "`declared_models=`",
                "`verdict_source=router_v1_models`",
                "`nodes=inference1 alone`",
                "an empty declared-pair table"
              ]
            }
          }
        ]
      },
      "type": "acceptance_criterion",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fleet-backend-reachability.test.ts -t 'AC-2'"
    },
    {
      "id": "AC-3",
      "scenario": {
        "tier": "visible",
        "topology": "single-node",
        "test_tier": "integration",
        "verification_service": "LiteLLM router /health on 127.0.0.1:4545 + the checked-in fleet role manifest",
        "negative_control": {
          "would_fail_if": [
            "the role verdict is taken from GET /v1/models which lists every alias at 200 regardless of backend health",
            "a role is judged healthy because the router answered 200 without matching its modelRevision against any deployment row",
            "a stranded role is reported with no error string",
            "the manifest role list is a hardcoded array rather than a read of the real file",
            "a role whose model appears in neither endpoint list is silently defaulted to healthy"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "ghost_role_manifest_fixture",
            "action": {
              "actor": "cli_user",
              "steps": [
                "run holo fleet:backend-check --manifest packages/platform/tests/fixtures/fleet/ghost-role-manifest.json --json against the live router /health"
              ]
            },
            "end_state": {
              "must_observe": [
                "`roles_checked=1 undeclared_roles=1 verdict_source=health_endpoint_rows`",
                "`ghost: no deployment row in healthy_endpoints or unhealthy_endpoints for Qwen3.9-999B-NOT-SERVED`",
                "`exit=1`"
              ],
              "must_not_observe": [
                "`undeclared_roles=0`",
                "`roles_checked=0`",
                "`verdict_source=models_list`",
                "`exit=0`",
                "a ghost verdict of healthy"
              ]
            }
          },
          {
            "start_ref": "live_platform_router_config",
            "action": {
              "actor": "cli_user",
              "steps": [
                "run holo fleet:backend-check --json against the real fleet/manifest.json and the live router",
                "print the per-role table including each matched deployment row and any error string"
              ]
            },
            "end_state": {
              "must_observe": [
                "`roles_checked=6 verdict_source=health_endpoint_rows`",
                "`roles=convergent,divergent,embed,judge,rerank,synthesis`",
                "a non-empty matched `model` string on every role verdict",
                "`health_source=http://127.0.0.1:4545/health`"
              ],
              "must_not_observe": [
                "`roles_checked=0`",
                "`verdict_source=models_list`",
                "`health_source=http://127.0.0.1:4545/v1/models`",
                "a stranded role verdict with an empty error string",
                "an empty per-role table"
              ]
            }
          }
        ]
      },
      "type": "acceptance_criterion",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fleet-backend-reachability.test.ts -t 'AC-3'"
    },
    {
      "id": "AC-4",
      "scenario": {
        "tier": "holdout",
        "topology": "multi-node",
        "test_tier": "integration",
        "verification_service": "oMLX 0.5.7 on inference2 (:8003 live, :8013 no listener) over Tailscale",
        "negative_control": {
          "would_fail_if": [
            "a connection error is swallowed and the pair defaults to served",
            "a connection error is folded into the stranded tally",
            "the endpoint response is mocked so the transport error never occurs",
            "the reachable row is assumed rather than probed"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "unreachable_node_fixture",
            "action": {
              "actor": "cli_user",
              "steps": [
                "run holo fleet:backend-check --config packages/platform/tests/fixtures/fleet/unreachable-node-router.config.yaml --json \u2014 no process started or stopped"
              ]
            },
            "end_state": {
              "must_observe": [
                "`unreachable_pairs=1 served_pairs=1 stranded_pairs=0`",
                "`unreachable: Qwen3.8-27B-8bit@inference2:8013`",
                "a non-empty transport error string on the :8013 row",
                "`served: Qwen3.8-27B-8bit@inference2:8003`",
                "`exit=1`"
              ],
              "must_not_observe": [
                "`unreachable_pairs=0`",
                "`served_pairs=2`",
                "`stranded_pairs=1 for the :8013 row`",
                "`exit=0`",
                "an empty error string on an unreachable row"
              ]
            }
          }
        ]
      },
      "type": "acceptance_criterion",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fleet-backend-reachability.test.ts -t 'AC-4'"
    },
    {
      "id": "AC-5",
      "scenario": {
        "tier": "visible",
        "topology": "single-node",
        "test_tier": "integration",
        "verification_service": "Real vitest integration project resolver on the repository worktree",
        "negative_control": {
          "would_fail_if": [
            "the suite guards with an `it.skip` that stands in as a stub for the assertion body, so the executed assertion set is empty and the runner still exits 0",
            "the anti-skip helper is imported but the call is omitted by an early return, making the guard a no-op and leaving the run summary unchanged from the skipped baseline `Tests 5 skipped (5)`",
            "the guard is a console warning with the throw removed, so the exit code is a hardcoded 0 and no failing test is recorded"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "no_live_env",
            "action": {
              "actor": "cli_user",
              "steps": [
                "run env -u PLATFORM_IT pnpm vitest run --project integration packages/platform/tests/integration/fleet-backend-reachability.test.ts"
              ]
            },
            "end_state": {
              "must_observe": [
                "`refusing skip-to-green`",
                "`PLATFORM_IT=1 required`",
                "`exit=1`"
              ],
              "must_not_observe": [
                "`Tests 5 skipped (5)`",
                "the word skipped anywhere in the run summary",
                "`exit=0`"
              ]
            }
          }
        ]
      },
      "type": "acceptance_criterion",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fleet-backend-reachability.test.ts -t 'AC-5'"
    }
  ]
}
-->
