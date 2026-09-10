================================================================================
TASK: FUL-INFRA-014 - Stand up the Sprint 05 verdict lane: isolated-Postgres operator-journey fixtures, live-service boot, and the verdict/probe surface policy
================================================================================

TASK_TYPE:  INFRA
STATUS:     Backlog
PRIORITY:   P1
POINTS:     5   # Fibonacci story points — see Effort Sizing
AGENT:      implementer=devops-engineer | reviewer=devops-reviewer
PROPOSED-BY: devops-engineer
TDD_MODE:   skipped | RED_GREEN_REQUIRED: no
SPRINT:     sprint-05-advance-or-retire-a-candidate-with-enforced-evidence
> Status: ⬜ Pending

--------------------------------------------------------------------------------
OUTCOME (1 sentence — observable success)
--------------------------------------------------------------------------------

Any FUL-PLAT-029..036 flow test imports createFulcrumVerdictContext from tests/harness/fulcrum-verdict-fixtures.ts and runs under pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts <flow-file> -t <FLOW_ID> with zero shared-state risk: unique DB per context, real migration runner, real CLI subprocesses, real HTTP route on an ephemeral port, guaranteed teardown — the six FUL-INFRA-014 self-tests all pass inside the same lane, and tests/sprint-04/**, tests/harness/fulcrum-vitest.config.ts, and .spec/e2e-policy/fulcrum-coldboot.json remain byte-identical.

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- [MUST] Every fixture row lands in the test-owned isolated Postgres created by createFulcrumTestContext (unique holocron_fulcrum_-prefixed database, real worktree migration runner, drop-on-dispose with the banned-name guard) and every service child is stopped in finally — a lane run may leave zero residue on this machine.
- [MUST] The live-service fixture boots the REAL composition root (bun packages/platform/src/index.ts) on an OS-assigned ephemeral port with env scoped keys and DATABASE_URL pointed at the isolated test DB, gated on /health readiness — never a mock server, never the shared :4111, never a leaked child process.
- [MUST] Every requirements[] row verifies through `pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/harness.test.ts -t "FUL-INFRA-014 TC-N ..."` — a *.test.* path this task owns under its write_allowed, replicating the FUL-INFRA-012 self-test pattern; no free-floating shell one-liners as proof commands.
- [NEVER] Never touch tests/sprint-04/**, tests/harness/fulcrum-vitest.config.ts, or relax .spec/e2e-policy/fulcrum-coldboot.json's forbidden-seed list — the sprint-04 lane's recorded gate evidence replays against those bytes verbatim, and the surface-policy edit may only ADD require_any / require_product_target_any entries, never remove or weaken banned_patterns.
- [STRICTLY] Strictly no writes under packages/platform/src/** — the fixture expresses everything through existing schema shapes: candidates.stage from candidateStageValues, claims + current beliefs rows (tx_to IS NULL), claim_evidence_bindings, touches, probes, and a completed mission_runs row with a committed research.plan@1 stage run.
- [STRICTLY] The cited-kill fixture must pass migration 0025's enforce_mission_human_gate exactly as written today (citation resolves to beliefs.id WHERE tx_to IS NULL) and the seeded run must satisfy the research.plan@1 validated check — the fixture never works around a Postgres gate, so FUL-PLAT-032/034's reconciliations remain the only change agents.

--------------------------------------------------------------------------------
IMPLEMENTATION STEPS (ordered)
--------------------------------------------------------------------------------

1. Create tests/harness/fulcrum-sprint05-vitest.config.ts as a standalone defineConfig mirroring tests/harness/fulcrum-vitest.config.ts (no extends, no plugins, no setupFiles) with name 'fulcrum-sprint05', include ['tests/sprint-05/*.test.ts'], testTimeout 300_000, hookTimeout 120_000; header comment states it is deliberately standalone so the verified sprint-04 lane is never re-scoped — no include widening is needed because the self-test lives at tests/sprint-05/harness.test.ts inside that glob.
2. Create tests/harness/fulcrum-verdict-fixtures.ts exporting createFulcrumVerdictContext(): call createFulcrumTestContext(), then run the real `holo fulcrum:mission-apply <dir> --json` (runHolo with the isolated DATABASE_URL) on a temp dir holding devRevenueMissionContract with a unique missionId (`s05-verdict-<hex>`) and a local.repo domain tier — reuse the sprint-04 held-out pattern from tests/sprint-04/fulcrum-measurement-no-model-call.test.ts; fail closed on nonzero exit.
3. Implement seeding on ctx.sql (real parameterized SQL against the isolated DB, each insert asserting a returned row): seedCandidate({ stage, nicheKey?, citedClaim?, refuteClaims? }) → inserts the candidates row (stage from candidateStageValues, metadata_json with no open challenge questions so selector journeys stay controllable), optionally n admitted claims (claimText, candidateId, polarity 'refute' when refuteClaims, status 'admitted', quoteText + passesGate true) each with a claim_evidence_bindings row and — when citedClaim — one linked beliefs row (claim_id, statement, tx_from now(), tx_to NULL); seedVerdictRun() → inserts one mission_runs row (template_key 'evidence-research', status 'completed', unique goal `s05-verdict-run-<hex>`, args_json { mission_id }) plus one mission_stage_runs row (stage_kind 'research.plan@1', status 'committed', role/model NULL) and returns { runId }; expose the running candidate list so WIP journeys can occupy the build slot by seeding stage 'developing'.
4. Implement startVerdictLiveService() by adapting packages/platform/tests/integration/service/harness.ts startLiveService: OS-ephemeral freePort, spawn bun packages/platform/src/index.ts with PORT/HOLO_PORT, DATABASE_URL = ctx.databaseUrl, fresh HOLO_KEY_RN/HOLO_KEY_MCP/HOLO_KEY_CONTROL values, waitForHealth readiness loop, capture stdout/stderr for failure diagnostics, stop() = SIGTERM→deadline→SIGKILL; return { baseUrl, port, keys, stdout, stderr, stop() }; ctx.dispose() stops any live service first, then ends the SQL client, drops exactly the owned database, and removes temp dirs — all in finally semantics.
5. Extend .spec/e2e-policy/fulcrum-surface.json: require_any += ['fulcrum verdict', 'fulcrum:verdict', 'fulcrum probe', 'fulcrum:probe'] (keep every existing entry); require_product_target_any += ['mission_verdicts', 'closeout_claim_id', 'UNCITED_KILL_REJECTED', 'WIP_ONE_EXCEEDED', 'PROBE_REQUIRED_FOR_VALIDATED']; banned_patterns and banned_success_oracles untouched; update only the $comment sentence to name sprint-05.
6. Author tests/sprint-05/harness.test.ts with exactly six tests named 'FUL-INFRA-014 TC-1 lane config shape', 'FUL-INFRA-014 TC-2 fixtures export', 'FUL-INFRA-014 TC-3 real Postgres context round trip', 'FUL-INFRA-014 TC-4 live service serves the inherited verdicts route', 'FUL-INFRA-014 TC-5 surface policy additions', 'FUL-INFRA-014 TC-6 sprint-04 lane byte identity' — TC-1 imports the config module and asserts name/include/timeouts; TC-2 imports the fixtures module and asserts the export; TC-3 creates a context, seeds a cited contender plus a 'developing' occupant plus a verdict run, asserts via SQL (candidates=2, current beliefs ≥ 1 with the returned beliefId, committed research.plan@1 stage row for the runId), disposes in finally; TC-4 boots the live service, fetches /health (< 400), POSTs an unknown-run verdict with the RN key and asserts 404 + errorCode MISSION_NOT_FOUND, stops service and disposes in finally; TC-5 reads and parses the surface policy JSON, asserting the new require_any spellings and mission_verdicts/closeout_claim_id product targets with banned_patterns untouched in length; TC-6 spawns `git diff --stat -- tests/sprint-04 tests/harness/fulcrum-vitest.config.ts .spec/e2e-policy/fulcrum-coldboot.json` and asserts empty stdout (fail closed when git is unavailable); the file carries a header comment naming it lane self-verification that asserts no FLOW-FULCRUM-* behavior.
7. Head the fixtures module with the boundary-contract doc-comment (boost touches shape, citation-unit duality claim+current-belief, research.plan@1 forward compatibility, active-build = stage vocabulary, ephemeral-service contract) so FEATURE implementers consume the contracts without reading this task.

--------------------------------------------------------------------------------
VERIFICATION CHECKLIST (each row's verify selects an owned *.test.* path)
--------------------------------------------------------------------------------

- TC-1: Run `pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/harness.test.ts -t "FUL-INFRA-014 TC-1 lane config shape"` — passes only when the imported config's test.name is 'fulcrum-sprint05', include contains exactly tests/sprint-05/*.test.ts, and testTimeout/hookTimeout match the sprint-04 lane values.
- TC-2: Run `pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/harness.test.ts -t "FUL-INFRA-014 TC-2 fixtures export"` — passes only when tests/harness/fulcrum-verdict-fixtures.ts imports cleanly and exports createFulcrumVerdictContext as a function.
- TC-3: Run `pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/harness.test.ts -t "FUL-INFRA-014 TC-3 real Postgres context round trip"` — passes only when createFulcrumVerdictContext() against real local Postgres applies real migrations, seeds a cited contender (returned beliefId resolves to a beliefs row with tx_to IS NULL), a 'developing' active-build occupant, and a verdict run with a committed research.plan@1 stage row (candidates=2, current beliefs ≥ 1, plan_stages=1), then disposes its uniquely named holocron_fulcrum_* database completely.
- TC-4: Run `pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/harness.test.ts -t "FUL-INFRA-014 TC-4 live service serves the inherited verdicts route"` — passes only when startVerdictLiveService() boots the real composition root on an ephemeral port against the isolated DB (/health < 400) and POST /api/missions/11111111-1111-4111-8111-111111111111/verdicts with the RN key answers 404 with errorCode MISSION_NOT_FOUND, with service and context torn down in finally.
- TC-5: Run `pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/harness.test.ts -t "FUL-INFRA-014 TC-5 surface policy additions"` — passes only when .spec/e2e-policy/fulcrum-surface.json parses and carries the 'fulcrum verdict' and 'fulcrum probe' require_any spellings plus the mission_verdicts and closeout_claim_id product targets, with banned_patterns unchanged in length.
- TC-6: Run `pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/harness.test.ts -t "FUL-INFRA-014 TC-6 sprint-04 lane byte identity"` — passes only when `git diff --stat -- tests/sprint-04 tests/harness/fulcrum-vitest.config.ts .spec/e2e-policy/fulcrum-coldboot.json` is empty: the verified sprint-04 lane, its config, and the coldboot policy are byte-identical to task start.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] tests/harness/fulcrum-sprint05-vitest.config.ts exists as a standalone config whose test.name is 'fulcrum-sprint05', whose include selects tests/sprint-05/*.test.ts, and whose timeouts mirror the sprint-04 lane.
- [ ] tests/harness/fulcrum-verdict-fixtures.ts imports cleanly and exports createFulcrumVerdictContext as a function.
- [ ] createFulcrumVerdictContext() against real local Postgres applies real migrations and seeds a cited candidate (beliefId resolves to a current beliefs row, tx_to IS NULL), a stage='developing' active-build occupant, and a verdict run carrying a committed research.plan@1 stage row, then disposes its uniquely named database completely.
- [ ] startVerdictLiveService() boots the real composition root on an OS-ephemeral port bound to the isolated DB and the inherited POST /api/missions/:id/verdicts answers 404 MISSION_NOT_FOUND under the RN key, with guaranteed teardown.
- [ ] .spec/e2e-policy/fulcrum-surface.json parses as JSON and carries the sprint-05 require_any spellings and the mission_verdicts / closeout_claim_id product targets without dropping any pre-existing entry or weakening banned_patterns.
- [ ] tests/sprint-04/**, tests/harness/fulcrum-vitest.config.ts, and .spec/e2e-policy/fulcrum-coldboot.json are byte-identical to task start (empty git diff --stat over those paths).
- [ ] Only SCOPE.writeAllowed files modified (git diff --name-only)

--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- tests/harness/fulcrum-sprint05-vitest.config.ts (NEW)
- tests/harness/fulcrum-verdict-fixtures.ts (NEW)
- tests/sprint-05/harness.test.ts (NEW)
- .spec/e2e-policy/fulcrum-surface.json (MODIFY)
writeProhibited:
- packages/platform/src/** — reason: boundary contract
- .spec/e2e-policy/fulcrum-coldboot.json (forbidden-seed list) — reason: boundary contract
- tests/sprint-04/** and tests/harness/fulcrum-vitest.config.ts — reason: boundary contract
- tests/sprint-05/** flow test files owned by FUL-PLAT-029..036 (harness.test.ts excepted) — reason: boundary contract

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. [PRIMARY PATTERN] tests/harness/fulcrum-fixtures.ts — createFulcrumTestContext / runHolo real-service fixture composition being extended (lines 50–257)
2. tests/sprint-04/harness.test.ts — the FUL-INFRA-012 lane self-test whose per-TC `vitest -t` rows are the requirement-row proof pattern being replicated
3. tests/harness/fulcrum-vitest.config.ts — the standalone sprint-04 lane shape the new config mirrors (whole file)
4. packages/platform/tests/integration/service/harness.ts — startLiveService ephemeral-port real composition-root boot (lines 120–200)
5. packages/platform/src/db/migrations/0025_deterministic_human_gate.sql — the enforce_mission_human_gate trigger the cited-kill and validated fixtures must satisfy exactly (whole file)

--------------------------------------------------------------------------------
CAPABILITY CHAIN
--------------------------------------------------------------------------------

touches_capabilities: ['CAP-GATE-01']
provides: The sprint-05 verification substrate every locked flow replay runs in: NEW tests/harness/fulcrum-sprint05-vitest.config.ts (standalone defineConfig mirroring the sprint-04 lane: no extends/plugins/setupFiles, include tests/sprint-05/*.test.ts, name 'fulcrum-sprint05', testTimeout 300_000, hookTimeout 120_000); NEW tests/harness/fulcrum-verdict-fixtures.ts exporting createFulcrumVerdictContext() which composes createFulcrumTestContext (isolated migrated test-owned Postgres + worktree-bound runHolo) with: a real `holo fulcrum:mission-apply` mission (devRevenueMissionContract pattern, unique missionId, local.repo domain tier), ctx.seedCandidate({ stage, nicheKey?, citedClaim?, refuteClaims? }) inserting candidates at any locked candidateStageValues stage plus optional admitted claims (polarity 'refute' for closeout journeys), claim_evidence_bindings, and — when citedClaim — a linked CURRENT beliefs row (tx_to IS NULL) satisfying migration 0025's trigger, ctx.seedVerdictRun() inserting a completed mission_runs row (unique goal so the run-level WIP partial index never trips) carrying args_json mission_id PLUS a committed research.plan@1 mission_stage_runs row so advance→validated journeys are blocked only by the probes gate FUL-PLAT-034 owns, ctx.startVerdictLiveService() booting the real composition root (bun packages/platform/src/index.ts) on an OS-ephemeral port with env scoped keys and DATABASE_URL bound to the isolated test DB (/health readiness, stop() teardown), and one ctx.dispose() that tears down service + database + temp dirs in finally; NEW tests/sprint-05/harness.test.ts — the lane's own self-test (FUL-INFRA-012 precedent, tests/sprint-04/harness.test.ts) whose six tests verify the checklist: config shape, fixtures export, real-Postgres round trip, live-service inherited-route proof, surface-policy additions, sprint-04 byte-identity; MODIFY .spec/e2e-policy/fulcrum-surface.json adding the `fulcrum verdict` / `fulcrum:verdict` / `fulcrum probe` / `fulcrum:probe` spellings to require_any and the literal product targets `mission_verdicts`, `closeout_claim_id`, `UNCITED_KILL_REJECTED`, `WIP_ONE_EXCEEDED`, `PROBE_REQUIRED_FOR_VALIDATED` to require_product_target_any.
consumes: createFulcrumTestContext + runHolo from tests/harness/fulcrum-fixtures.ts (FUL-INFRA-012); the FUL-INFRA-012 self-test pattern (tests/sprint-04/harness.test.ts — per-TC vitest -t rows); the startLiveService boot pattern from packages/platform/tests/integration/service/harness.ts (ephemeral freePort, waitForHealth, SIGTERM→SIGKILL stop); the inherited POST /api/missions/:id/verdicts route (appendMissionVerdictFromHttp) and its mission_verdicts / mission_verdict_rejections transaction; migration 0025's enforce_mission_human_gate trigger (cited-kill beliefs citation, research.plan@1 validated check, run-level WIP index); the fulcrum ledger schema (candidates, claims, beliefs, claim_evidence_bindings, touches, probes, mission_runs, mission_stage_runs).
boundary_contracts: The cited-kill fixture satisfies migration 0025 exactly: the citation unit must resolve to a beliefs row with tx_to IS NULL, so the fixture seeds BOTH a claim and a linked current belief — whichever citation unit FUL-PLAT-032's reconciliation picks (claim id CLI-side or belief id direct), the fixture serves it; the seeded verdict run carries a committed research.plan@1 stage run so the fixture stays valid whether FUL-PLAT-034 keeps or drops that check alongside the new probes gate; a boost verdict must persist touches(touch_type='verdict', source='boost', ref_id=<candidateId>) — the exact shape the landed selector's loadBoostCounts reads; active-build occupancy is expressed ONLY through candidates.stage from the locked vocabulary (the fixture's occupied slot is stage='developing', matching FUL-PLAT-033's partial-index design) — never a new column; the live service is a real Hono composition root on an ephemeral port reached exactly like fulcrum:ack-brief (--url <base> / HOLO_PLATFORM_URL, RN-scoped key) — the fixture serves both the real-HTTP and in-process paths; the fixture's mission_runs row is status='completed' with a unique goal so the mission_runs_active_subject_wip_one_uidx partial index (pending/running/suspended only) never rejects the seed; tests/sprint-05/harness.test.ts is lane self-verification only — it asserts no FLOW-FULCRUM-* behavior and never substitutes for a FEATURE task's red-first flow test.

--------------------------------------------------------------------------------
DESIGN
--------------------------------------------------------------------------------

- pattern: Standalone per-sprint Vitest lane plus one shared real-service fixture module that composes the landed createFulcrumTestContext (real `fulcrum:mission-apply` via the worktree CLI, parameterized SQL seeding on the isolated DB, startLiveService-style ephemeral composition-root boot with finally teardown), self-verified by a harness.test.ts inside the lane's own include glob — the sprint-04 FUL-INFRA-012 composition extended with verdict-journey seeding and never re-scoped.
- pattern_source: tests/harness/fulcrum-fixtures.ts:50-257
- anti_pattern: None

--------------------------------------------------------------------------------
VERIFICATION GATES
--------------------------------------------------------------------------------

- pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/harness.test.ts — all six FUL-INFRA-014 TC tests pass, proving the lane config exists and parses, the fixtures import, the real-Postgres context round trip works, the live service boots and serves the inherited verdicts route (404 MISSION_NOT_FOUND under the RN key), the surface policy carries the sprint-05 additions, and the sprint-04 lane + coldboot policy are byte-identical; per-row selectors are the -t "FUL-INFRA-014 TC-N ..." forms in requirements[].verify.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

Depends on: none
Blocks:     none

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

**Current state:** createFulcrumTestContext + runHolo from tests/harness/fulcrum-fixtures.ts (FUL-INFRA-012); the FUL-INFRA-012 self-test pattern (tests/sprint-04/harness.test.ts — per-TC vitest -t rows); the startLiveS
**Gap:** Give all seven sprint-05 FEATURE tasks one real-service lane they can author RED-first flow tests in on day one: a standalone Vitest config selecting tests/sprint-05/*.test.ts, and a single fixtures module that yields — in one call — an isolated migrated real Postgres carrying a real applied fulcrum mission, candidates at chosen stages with current-belief citations, a verdict-ready mission run, an optional occupied active build, and a real ephemeral-port live Hono service bound to that same database, plus the surface-policy entries that let verdict/probe evidence pass governance — with the whole substrate verified by its own self-test inside the lane it provides.

--------------------------------------------------------------------------------
BRIEF (specialist authoring intent — full fidelity)
--------------------------------------------------------------------------------

Create the sprint-05 verification lane the seven FEATURE tasks author RED-first flow tests in: a standalone tests/harness/fulcrum-sprint05-vitest.config.ts (mirroring the sprint-04 lane's deliberate isolation, selecting only tests/sprint-05/*.test.ts) and tests/harness/fulcrum-verdict-fixtures.ts whose single createFulcrumVerdictContext() composes createFulcrumTestContext with a real `fulcrum:mission-apply` mission, SQL seeding for candidates at any locked stage with cited claims + current beliefs rows (tx_to NULL — the exact unit migration 0025's trigger demands), a completed verdict run carrying a committed research.plan@1 stage row (so the probes gate FUL-PLAT-034 owns is the only validation blocker), an occupied active build at stage 'developing', and a real ephemeral-port live Hono boot of packages/platform/src/index.ts bound to the isolated DB with finally-everything teardown. Extend .spec/e2e-policy/fulcrum-surface.json (additions only) so verdict/probe evidence passes governance. Verify the substrate with tests/sprint-05/harness.test.ts — six FUL-INFRA-014 TC tests inside the lane itself, one per checklist item, each replayable via its -t selector (FUL-INFRA-012 harness.test.ts precedent) so every requirements[] row proves through a *.test.* path this task owns. Zero product code, zero model calls, zero router leases; the sprint-04 lane and the coldboot policy stay byte-identical, and the FEATURE tasks' RED runs remain the behavioral proof.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-INFRA-014",
  "tdd_mode": "skipped",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": false,
    "requires_seeded_evidence": false
  },
  "fixtures": {},
  "requirements": [
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "tests/harness/fulcrum-sprint05-vitest.config.ts exists as a standalone config whose test.name is 'fulcrum-sprint05', whose include selects tests/sprint-05/*.test.ts, and whose timeouts mirror the sprint-04 lane.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/harness.test.ts -t \"FUL-INFRA-014 TC-1 lane config shape\"",
      "maps_to_ac": null
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "tests/harness/fulcrum-verdict-fixtures.ts imports cleanly and exports createFulcrumVerdictContext as a function.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/harness.test.ts -t \"FUL-INFRA-014 TC-2 fixtures export\"",
      "maps_to_ac": null
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "createFulcrumVerdictContext() against real local Postgres applies real migrations and seeds a cited candidate (beliefId resolves to a current beliefs row, tx_to IS NULL), a stage='developing' active-build occupant, and a verdict run carrying a committed research.plan@1 stage row, then disposes its uniquely named database completely.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/harness.test.ts -t \"FUL-INFRA-014 TC-3 real Postgres context round trip\"",
      "maps_to_ac": null
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "startVerdictLiveService() boots the real composition root on an OS-ephemeral port bound to the isolated DB and the inherited POST /api/missions/:id/verdicts answers 404 MISSION_NOT_FOUND under the RN key, with guaranteed teardown.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/harness.test.ts -t \"FUL-INFRA-014 TC-4 live service serves the inherited verdicts route\"",
      "maps_to_ac": null
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": ".spec/e2e-policy/fulcrum-surface.json parses as JSON and carries the sprint-05 require_any spellings and the mission_verdicts / closeout_claim_id product targets without dropping any pre-existing entry or weakening banned_patterns.",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/harness.test.ts -t \"FUL-INFRA-014 TC-5 surface policy additions\"",
      "maps_to_ac": null
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "tests/sprint-04/**, tests/harness/fulcrum-vitest.config.ts, and .spec/e2e-policy/fulcrum-coldboot.json are byte-identical to task start (empty git diff --stat over those paths).",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/harness.test.ts -t \"FUL-INFRA-014 TC-6 sprint-04 lane byte identity\"",
      "maps_to_ac": null
    }
  ]
}
-->
