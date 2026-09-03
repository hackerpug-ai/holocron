# SPEC-REPAIR-FUL-FIX-003: Make scoped isolation and 0 unscoped TRUNCATE the same contract

> Status: ✅ Completed
> Commit: aa8b207f
> Completed: 2026-09-03T05:53:59Z
> Assignee: mastra-planner
> Priority: P0
> Type: SPEC-REPAIR
> Sprint: sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference
> Classification: task_contract_invalid
> TDD_MODE: skipped · RED_GREEN_REQUIRED: no
> Depends on: None
> Blocks: FUL-FIX-003
> CHOSEN_RESET_MODEL: 2 (no append-only reset)

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

FUL-FIX-003 uses **reset model 2**: no append-only reset. Isolation is a unique per-run `mission_id` plus mission-scoped assertions. MUST / WRITE-ALLOWED / AC-4 agree: do not call `resetFulcrumLedger()`; AC-4 observes 0 `TRUNCATE`, 0 `DELETE`, and 0 `UPDATE` against the 8 append-only tables. AC-2 counts admitted claims via `claims c INNER JOIN candidates cand ON cand.id = c.candidate_id WHERE cand.mission_id = $1`, because `claims` has no `mission_id` column. WRITE-ALLOWED stays the five test/helper paths; `fulcrum-ledger-reset.ts` and all `packages/platform/src/**` stay prohibited.

--------------------------------------------------------------------------------
CHOSEN RESET MODEL
--------------------------------------------------------------------------------

**Model 2 — no append-only reset** (default recommendation). Original FUL-FIX-003 forbade `packages/platform/src/**`. The landed `resetFulcrumLedger(sql)` takes no `mission_id` and `TRUNCATE`s all 8 tables; PostgreSQL `TRUNCATE` has no `WHERE`; migration 0043 unlocks `TRUNCATE` only; 0041 still raises `TABLE_APPEND_ONLY` on `DELETE`/`UPDATE`.

Model 1 (scoped `resetFulcrumLedger(sql, { missionId })` + a new contiguous GUC-authorized DELETE migration) would have required WRITE-ALLOWING the helper and a new migration under `src/db/migrations/`. That expands the original NEVER `src/**` boundary, so it was not chosen.

--------------------------------------------------------------------------------
BLOCKER EVIDENCE
--------------------------------------------------------------------------------

Classification: `task_contract_invalid`. FUL-FIX-003 implementer `01a0653b-663f-7481-bbf6-e1e887e7caa9` returned blocked with no commit. Independently re-checked on main `47b2883d`:

- `resetFulcrumLedger(sql)` in `packages/platform/tests/integration/helpers/fulcrum-ledger-reset.ts:68-78` takes no mission_id and issues `TRUNCATE TABLE` of all 8 append-only tables. PostgreSQL TRUNCATE has no WHERE.
- That helper is not in FUL-FIX-003 WRITE-ALLOWED. NEVER modify `packages/platform/src/**`.
- Migration 0043 unlocks TRUNCATE only. 0041 `BEFORE UPDATE OR DELETE` still raises `TABLE_APPEND_ONLY`, so `DELETE ... WHERE mission_id = $1` is refused even with the GUC on.
- Pre-repair AC-4 MUST_OBSERVE unscoped TRUNCATE count = 0 and MUST_NOT_OBSERVE a captured TRUNCATE with no mission_id, while MUST required calling that helper. Those two cannot both be true.
- Pre-repair AC-2 required `SELECT count(*) FROM claims WHERE mission_id = scope A`. `claims` (evidence.ts) has no `mission_id`; mission lives on `candidates.mission_id`.

Calling the current helper, wrapping TRUNCATE in a decorative mission GUC, intercepting `sql.unsafe`, or no-op reset would stub AC-4.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS
--------------------------------------------------------------------------------

**MUST**

- Choose **exactly one** reset model and make MUST / WRITE-ALLOWED / AC-4 oracles agree. This repair chose **model 2**:
  1. **Scoped reset (not chosen):** WRITE-ALLOW `fulcrum-ledger-reset.ts` plus a new contiguous migration that lets the existing (or a new) GUC authorize scoped DELETE of one mission's ledger rows. `resetFulcrumLedger(sql, { missionId })` must not TRUNCATE. UPDATE stays forbidden.
  2. **No append-only reset (chosen):** drop the MUST that suites call `resetFulcrumLedger()`. Reword AC-4 to observe 0 TRUNCATE / 0 DELETE / 0 UPDATE against the 8 tables. Isolation is unique per-run `mission_id` plus mission-scoped assertions.
- Rewrite AC-2 SQL to join `claims` → `candidates.mission_id` (or add `claims.mission_id` only if the chosen model already WRITE-ALLOWS a schema migration). Literal `claims.mission_id` cannot run on the landed schema.
- Keep: per-run unique mission_id (not a per-file constant), delete `compileResilient` (do not rename), 5 consecutive whole-lane runs under default parallel vitest workers, NEVER serialize the whole integration project, NEVER edit `fulcrum-substrate-roles.test.ts`.
- "Whole integration lane" means the three rewired Fulcrum suites (admission, ledger-contract, mission-contract), excluding `fulcrum-lane-isolation.test.ts` to avoid recursion. It does **not** mean the entire `pnpm test:integration` project.
- validate_scenario.py on the repaired FUL-FIX-003 contract must exit 0 with ok true.

**NEVER**

- Never edit product code or tests in this SPEC-REPAIR. Only FUL-FIX-003.md and this SPEC-REPAIR file.
- Never treat SET LOCAL + unscoped TRUNCATE as isolation.
- Never stub `resetFulcrumLedger` as a no-op.
- Never keep both "must call resetFulcrumLedger()" and "0 unscoped TRUNCATE" while the helper still TRUNCATEs all 8 tables.

--------------------------------------------------------------------------------
GUARDRAILS
--------------------------------------------------------------------------------

**WRITE-ALLOWED**

- `.spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/SPEC-REPAIR-FUL-FIX-003.md`
- `.spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/FUL-FIX-003-isolate-the-fulcrum-integration-lane-so-a-real-regression-is-not-a-known-flake.md`

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

- [ ] AC-1: FUL-FIX-003 MUST/AC-4/WRITE-ALLOWED describe one reset model; AC-2 SQL matches landed schema; validate_scenario exits 0

AC-1:

  TEST_TIER:            unit
  VERIFICATION_SERVICE: on-disk FUL-FIX-003 task contract + canonical validate_scenario.py
  TDD_STATE:            skipped

  SCENARIO:
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          FUL-FIX-003 task file on disk
    NEGATIVE_CONTROL: MUST still requires calling unscoped resetFulcrumLedger while AC-4 forbids unscoped TRUNCATE; AC-2 still selects claims.mission_id; validate_scenario skipped
    EVIDENCE:         file_artifact
    CASES:
      - START_REF: conflicting_reset_contract
        ACTOR:     planner
        STEP:      rewrite FUL-FIX-003 MUST, WRITE-ALLOWED, AC-2, and AC-4 so they describe exactly one reset model
        STEP:      rewrite AC-2 to count via candidates.mission_id unless a schema migration is WRITE-ALLOWED
        STEP:      validate_scenario the repaired contract
        MUST_OBSERVE:     FUL-FIX-003 no longer requires both "call resetFulcrumLedger()" and "0 unscoped TRUNCATE" against the current unscoped helper
        MUST_OBSERVE:     AC-2 must_observe does not require the literal `claims.mission_id` column
        MUST_OBSERVE:     validate_scenario.py exits 0 with ok true
        MUST_OBSERVE:     CRITICAL CONSTRAINTS still contain the literals `compileResilient` and `per-run unique`
        MUST_NOT_OBSERVE: empty WRITE-ALLOWED list
        MUST_NOT_OBSERVE: AC-2 SQL `WHERE mission_id` on claims with no join
        MUST_NOT_OBSERVE: validate_scenario non-zero
        MUST_NOT_OBSERVE: product-code paths in the git diff

  VERIFY: python3 -c 'import json,re,subprocess,sys; from pathlib import Path; p=Path(".spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/FUL-FIX-003-isolate-the-fulcrum-integration-lane-so-a-real-regression-is-not-a-known-flake.md"); t=p.read_text(); assert "compileResilient" in t and "per-run unique" in t; assert "route every ledger reset through resetFulcrumLedger" not in t; end="--"+">"; m=re.search(r"<!-- REQUIREMENT-CONTRACT v1 "+end+r"\s*<!--\s*(\{.*?\})\s*"+end,t,re.S); assert m, "missing REQUIREMENT-CONTRACT"; c=json.loads(m.group(1)); assert c["task_id"]=="FUL-FIX-003"; ac2=next(r for r in c["requirements"] if r["id"]=="AC-2"); blob=" ".join(ac2["scenario"]["cases"][0]["action"]["steps"]+ac2["scenario"]["cases"][0]["end_state"]["must_observe"]); assert "FROM claims WHERE mission_id" not in blob; assert "INNER JOIN candidates" in blob and "cand.mission_id" in blob; ac4=next(r for r in c["requirements"] if r["id"]=="AC-4"); obs=" ".join(ac4["scenario"]["cases"][0]["end_state"]["must_observe"]); nobs=" ".join(ac4["scenario"]["cases"][0]["end_state"]["must_not_observe"]); assert "TRUNCATE" in obs and "reads 0" in obs; assert "0 reset calls captured" not in nobs; wa=t.split("WRITE-ALLOWED",1)[1].split("WRITE-PROHIBITED",1)[0]; assert "fulcrum-admission.test.ts" in wa and wa.strip(); assert "fulcrum-ledger-reset.ts" not in wa; assert "packages/platform/src/" not in wa; ac1=next(r for r in c["requirements"] if r["id"]=="AC-1"); s=" ".join(ac1["scenario"]["cases"][0]["action"]["steps"]); assert "fulcrum-admission.test.ts" in s and "fulcrum-ledger-contract.test.ts" in s and "fulcrum-mission-contract.test.ts" in s; v=subprocess.run(["python3","/Users/justinrich/Projects/brain/tools/validate-scenario/validate_scenario.py"],input=json.dumps(c),text=True,capture_output=True); sys.stdout.write(v.stdout); sys.stderr.write(v.stderr); r=json.loads(v.stdout); assert v.returncode==0 and r.get("ok") is True and r.get("violations")==[]; print("model=2 validate_scenario ok")'

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- Depends on: None
- Blocks: FUL-FIX-003

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "SPEC-REPAIR-FUL-FIX-003",
  "tdd_mode": "skipped",
  "verification_policy": {
    "requires_tests": false,
    "requires_red_evidence": false,
    "requires_seeded_evidence": false
  },
  "fixtures": {
    "conflicting_reset_contract": {
      "description": "FUL-FIX-003 MUST routes every reset through unscoped resetFulcrumLedger() while AC-4 forbids unscoped TRUNCATE, and AC-2 selects claims.mission_id which does not exist",
      "seed_method": "migration_fixture",
      "records": [
        "resetFulcrumLedger issues TRUNCATE of 8 tables with no mission_id",
        "claims has no mission_id column",
        "WRITE-ALLOWED omits fulcrum-ledger-reset.ts and all src/** migrations"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "scenario": {
        "tier": "visible",
        "test_tier": "unit",
        "primary": true,
        "unit_test_justified": "UNIT_TEST_JUSTIFIED: This task involves pure contract-text repair with zero product I/O — unit tests justified because the proof is the on-disk FUL-FIX-003 markdown + validate_scenario.py.",
        "topology": "single-node",
        "verification_service": "on-disk FUL-FIX-003 task contract + canonical validate_scenario.py",
        "negative_control": {
          "would_fail_if": [
            "MUST still requires calling unscoped resetFulcrumLedger while AC-4 forbids unscoped TRUNCATE",
            "AC-2 still selects claims.mission_id",
            "validate_scenario is skipped so a stub contract is accepted",
            "the reset path is stubbed as a no-op helper"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "conflicting_reset_contract",
            "action": {
              "actor": "planner",
              "steps": [
                "rewrite FUL-FIX-003 MUST, WRITE-ALLOWED, AC-2, and AC-4 so they describe exactly one reset model",
                "rewrite AC-2 to count via candidates.mission_id unless a schema migration is WRITE-ALLOWED",
                "validate_scenario the repaired contract"
              ]
            },
            "end_state": {
              "must_observe": [
                "FUL-FIX-003 no longer requires both call resetFulcrumLedger() and 0 unscoped TRUNCATE against the current unscoped helper",
                "AC-2 must_observe does not require the literal `claims.mission_id` column",
                "validate_scenario.py exits 0 with ok true",
                "CRITICAL CONSTRAINTS still contain the literals `compileResilient` and `per-run unique`"
              ],
              "must_not_observe": [
                "empty WRITE-ALLOWED list",
                "AC-2 SQL WHERE mission_id on claims with no join",
                "validate_scenario non-zero",
                "product-code paths in the git diff"
              ]
            }
          }
        ]
      },
      "verify": "python3 -c 'import json,re,subprocess,sys; from pathlib import Path; p=Path(\".spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/FUL-FIX-003-isolate-the-fulcrum-integration-lane-so-a-real-regression-is-not-a-known-flake.md\"); t=p.read_text(); assert \"compileResilient\" in t and \"per-run unique\" in t; assert \"route every ledger reset through resetFulcrumLedger\" not in t; end=\"--\"+\">\"; m=re.search(r\"<!-- REQUIREMENT-CONTRACT v1 \"+end+r\"\\s*<!--\\s*(\\{.*?\\})\\s*\"+end,t,re.S); assert m, \"missing REQUIREMENT-CONTRACT\"; c=json.loads(m.group(1)); assert c[\"task_id\"]==\"FUL-FIX-003\"; ac2=next(r for r in c[\"requirements\"] if r[\"id\"]==\"AC-2\"); blob=\" \".join(ac2[\"scenario\"][\"cases\"][0][\"action\"][\"steps\"]+ac2[\"scenario\"][\"cases\"][0][\"end_state\"][\"must_observe\"]); assert \"FROM claims WHERE mission_id\" not in blob; assert \"INNER JOIN candidates\" in blob and \"cand.mission_id\" in blob; ac4=next(r for r in c[\"requirements\"] if r[\"id\"]==\"AC-4\"); obs=\" \".join(ac4[\"scenario\"][\"cases\"][0][\"end_state\"][\"must_observe\"]); nobs=\" \".join(ac4[\"scenario\"][\"cases\"][0][\"end_state\"][\"must_not_observe\"]); assert \"TRUNCATE\" in obs and \"reads 0\" in obs; assert \"0 reset calls captured\" not in nobs; wa=t.split(\"WRITE-ALLOWED\",1)[1].split(\"WRITE-PROHIBITED\",1)[0]; assert \"fulcrum-admission.test.ts\" in wa and wa.strip(); assert \"fulcrum-ledger-reset.ts\" not in wa; assert \"packages/platform/src/\" not in wa; ac1=next(r for r in c[\"requirements\"] if r[\"id\"]==\"AC-1\"); s=\" \".join(ac1[\"scenario\"][\"cases\"][0][\"action\"][\"steps\"]); assert \"fulcrum-admission.test.ts\" in s and \"fulcrum-ledger-contract.test.ts\" in s and \"fulcrum-mission-contract.test.ts\" in s; v=subprocess.run([\"python3\",\"/Users/justinrich/Projects/brain/tools/validate-scenario/validate_scenario.py\"],input=json.dumps(c),text=True,capture_output=True); sys.stdout.write(v.stdout); sys.stderr.write(v.stderr); r=json.loads(v.stdout); assert v.returncode==0 and r.get(\"ok\") is True and r.get(\"violations\")==[]; print(\"model=2 validate_scenario ok\")'"
    }
  ]
}
-->
