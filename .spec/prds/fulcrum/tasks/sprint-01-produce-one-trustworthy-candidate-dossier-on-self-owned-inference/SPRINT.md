---
sprint: 1
sequence: 1
slug: produce-one-trustworthy-candidate-dossier-on-self-owned-inference
timeline: Phase 1
status: Completed
fidelity: committed
prd: .spec/prds/fulcrum/README.md
roadmap: .spec/prds/fulcrum/ROADMAP.md
planned_from_roadmap_sha: a7e465c134bdd377886cd60c17c4852ef4bdce94675ebeb967825ab8ba8b8f3f
planned_from_source_sha: 6017eebcecfb2bbb8601ac9b61e29fc1ac9f76f5
source_kind: git-head
planned_at: 2026-08-28T06:06:27Z
planned_by: kb-sprint-tasks-plan v4.8
proposed_by: mastra-planner + devops-engineer
task_count: 15
points_total: 69
---

# Sprint 01: Produce one trustworthy candidate dossier on self-owned inference

**Status:** Completed
> Progress: 11/25 tasks completed · closed 2026-09-03T19:56:45Z by human operator
> Human testing gate remains a verified **fail** (0/5) — see [GATE-RESULTS.md](./GATE-RESULTS.md). Remaining original FUL-PLAT/INFRA tasks stay Pending; they were not marked complete.
**Sequence:** 1
**Timeline:** Phase 1
**Fidelity:** committed
**Proposed by:** mastra-planner + devops-engineer

## Overview

Fulcrum's first vertical slice: one legal mission invocation runs a complete, fixed-budget research
cycle end to end on holocron's self-owned local inference substrate, and returns a candidate dossier
whose every claim survived the deterministic evidence gate.

The slice stands up the substrate (compliant `divergent` / `convergent` / `embed` roles on both
inference minis, load-balanced by an image-local LiteLLM router), the append-only Fulcrum ledger in
Postgres, the deterministic admission → independence → quote-verification → scoring chain, one
governed corpus fetch, router-truthful inference attestation, the typed cycle, atomic commit with
idempotent replay, dossier rendering, idempotent publish + 1024-dim embedding, and the `holo fulcrum`
CLI surface that returns it all.

Nothing self-certifies. The evidence gate is a pure deterministic module — agents produce claims,
they never judge them — and the human gate below owns the done-bit.

## Where this code lives

All work in this sprint lands **inside `packages/platform`** — the Mastra + Hono + Postgres backend package. Fulcrum is in-process there; it is not its own package and gets no `package.json` or build target. Every path in the task files below is repo-root-relative and already carries the `packages/platform/` prefix; a bare `src/…` path is stale, resolve it under `packages/platform/src/…`.

Commands run from the **monorepo root**: the Vitest `integration` project already globs `packages/platform/tests/integration/**`, so each task's TC commands work verbatim. Secrets resolve to `packages/platform/config/secrets.yaml`. Do not add Fulcrum dependencies or scripts to the root `package.json` — it is a private `pnpm --filter` orchestrator only.

Full boundary and its consequences: [Architecture Posture stance 7](../../09-technical-requirements/01-architecture-posture.md).

## Human Testing Gate

**Gate:** Running `holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin'` against the deployed platform returns the literal values `status=committed`, `template=evidence-research`, and `admission=admitted` with non-empty `candidate_id` and `dossier_path` values.

**Entrypoint:** `holo fulcrum '<goal>'`

**Before (RED at sprint start):** The existing Fulcrum alias can invoke inherited evidence-research
behavior, but no deployed path can route the complete Fulcrum cycle through compliant local roles,
persist the Fulcrum ledger and deterministic gate, atomically commit the result, or return an
admitted candidate dossier.

**Demonstrates:** UC-LIS-01, UC-LIS-02, UC-CYC-01, UC-CYC-04, UC-LED-02, UC-LED-03, UC-LED-04, UC-LED-05

## Human Test Deliverable

A stranger, given only the steps below, can run the deployed platform and watch one goal become one
admitted, quote-verified, scored, published candidate dossier — and can watch the same command
refuse to fake it when the budget is exhausted or the claims are canned.

### Test Steps

*(as many as coverage requires — no numeric cap; each runnable by a stranger verbatim)*

1. Run `holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin'` with real Postgres, the real corpus, and the deployed local inference fleet — the command prints `status=committed`, `template=evidence-research`, `admission=admitted`, a non-empty `candidate_id`, and a non-empty `dossier_path`.
   `exercises: FUL-INFRA-001, FUL-INFRA-002, FUL-PLAT-001, FUL-PLAT-005, FUL-PLAT-006, FUL-PLAT-007, FUL-PLAT-008, FUL-PLAT-009, FUL-PLAT-012`
2. Open the generated `.holocron/fulcrum/dossiers/{candidateId}.md` surface named by `dossier_path` — it contains the literal values `Admission: admitted` and `Verified quote: true`, a non-empty numeric `Belief score`, a non-empty `Domain tier version`, a verbatim quote, its source URL, requested roles `divergent` and `convergent`, distinct non-empty resolved model identities, a serving backend of `inference1` or `inference2` for every chat stage, and `Embedding dimensions: 1024`.
   `exercises: FUL-INFRA-001, FUL-INFRA-002, FUL-PLAT-001, FUL-PLAT-002, FUL-PLAT-003, FUL-PLAT-004, FUL-PLAT-007, FUL-PLAT-010, FUL-PLAT-011, FUL-PLAT-012`
3. Run `holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin' --idempotency-key fulcrum-human-gate-01 --json` twice — the second response contains `"replay":true` and returns the same non-empty `runId`, `candidateId`, and `dossierPath` as the first response.
   `exercises: FUL-PLAT-009, FUL-PLAT-011, FUL-PLAT-012`
4. Run `holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin' --budget-usd 0.000001 --fresh --json` — the response contains `"status":"budget_exceeded"` and contains no `candidateId` or `dossierPath`.
   `exercises: FUL-PLAT-008, FUL-PLAT-009, FUL-PLAT-012`
5. Create `/tmp/fulcrum-canned.json` containing `[{"claim":"invented success"}]`, then run `holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin' --claims /tmp/fulcrum-canned.json --fresh --json` — the response contains `"errorCode":"FULCRUM_CORPUS_ONLY"` and contains no `candidateId` or `dossierPath`.
   `exercises: FUL-PLAT-006, FUL-PLAT-012`

**Dark tasks:** FUL-INFRA-003 (8 pts) — No stranger-verbatim product step invokes a test runner,
fault injector, or evaluation harness. This task is intentionally dark because it independently
rejects false product success against real services. It is 8 of 69 committed points, or 11.6%,
below the 30% ceiling.

## Closure

**Closed:** 2026-09-03T19:56:45Z by human operator (`mark sprint 1 in fulcrum as complete`).
**Human testing gate:** verified fail, 0/5 steps (`gate-verification.json`, run `2026-09-03T19:31:58Z`, commit `6757c37c`). The product CLI still returns `MISSION_RUNTIME_FAILED`; `--budget-usd` is unknown; canned `--claims` is not rejected as `FULCRUM_CORPUS_ONLY`.
**Task ledger:** 11/25 completed (FUL-INFRA-001, FUL-PLAT-001, six FUL-FIX tasks, plus learned SPEC-REPAIR rows counted in the 11). Original FUL-INFRA-002, FUL-INFRA-003, and FUL-PLAT-002 through FUL-PLAT-012 remain ⬜ Pending. Closing the sprint does not complete those tasks.

## Failed Gate Remediation

The verified 2026-08-31 early probe failed all five steps while this sprint was still incomplete.
The Mastra planning specialist traced each failure to existing task contracts and proposed no new
tasks (`expanded_tasks: []`). Adding duplicate tasks would create parallel ownership of the same
files and acceptance criteria without closing a new capability gap.

| Gate step | Observed failure | Existing task coverage |
|---|---|---|
| 1 | `MISSION_RUNTIME_FAILED`; no committed dossier result | FUL-INFRA-001, FUL-INFRA-002, FUL-PLAT-001, FUL-PLAT-005 through FUL-PLAT-009, FUL-PLAT-012, FUL-INFRA-003 |
| 2 | No `dossier_path`, so no dossier literals to inspect | FUL-PLAT-002 through FUL-PLAT-004, FUL-PLAT-007, FUL-PLAT-010 through FUL-PLAT-012, FUL-INFRA-003 |
| 3 | Both keyed runs failed before ledger commit; replay IDs absent | FUL-PLAT-009, FUL-PLAT-011, FUL-PLAT-012, FUL-INFRA-003 |
| 4 | `--budget-usd` is not parsed; no `budget_exceeded` outcome | FUL-PLAT-008, FUL-PLAT-009, FUL-PLAT-012, FUL-INFRA-003 |
| 5 | `--claims` is still injected instead of rejected as corpus-only | FUL-PLAT-006, FUL-PLAT-012, FUL-INFRA-003 |

**Disposition:** resume the existing dependency waves, then rerun the unchanged five-step gate only
after every task is complete and integrated. Before resuming, the runner must reconcile landed task
commits with its tracker projection; task and sprint status lines remain runner-owned and are not
hand-edited by this planning pass.

## Reconciliation (2026-09-12)

The 2026-09-12 gate rerun (verified fail, 0/5, against `holocron_nonprod`) was reconciled against landed commits in [FUL01-RECONCILIATION.md](./FUL01-RECONCILIATION.md). In short:

- FUL-PLAT-002 (`a70ca3346`) and FUL-PLAT-005 (`cb7623876`) are already merged; each keeps a small amended delta.
- FUL-INFRA-002 is superseded by ADR-007 and `843c73f05`.
- FUL-PLAT-004, FUL-PLAT-007, FUL-PLAT-009, FUL-PLAT-010, FUL-PLAT-011, and FUL-PLAT-012 carry a Reconciliation amendment scoped to the remaining delta.
- FUL-PLAT-003, FUL-PLAT-006, FUL-PLAT-008, and FUL-INFRA-003 carry a Reconciliation note with required spec repairs.
- FUL-FIX-005, FUL-FIX-006, and FUL-FIX-022 own gaps no task owned: corpus ingest with provenance, retiring failed runs before a rerun, and moving sprint 03's passed gate off `--claims`.
- FUL-FIX-024 (RC0) runs the whole integration project on one private Postgres cluster per run, with a tripwire for the shared port; FUL-FIX-023 refuses mission-table truncation anywhere else, as defense in depth.
- FUL-FIX-024's AC-7 is a local proof on the host that runs the lane today (team-lead ruling, 2026-09-12), so RC0 is not blocked. The CI integration lane has no runner at all and has not run since at least 2026-09-05; verifying a runner and dispatching `ci-integration.yml` is operator follow-up FUL-OPS-001 (BLOCKED-ON-OPERATOR-PUSH), which has its own status and blocks no wave.
- The shared-database reset from web-client `holo seed:e2e --reset` is owned by web-client sprint-06 task FIX-GATE06-5. Its landing is a hard prerequisite for the corpus-ingest pre-step and the gate rerun.

Status cells in the table below remain runner-owned.

## Tasks

| ID | Title | Agent | Points | Wave | Status |
|----|-------|-------|--------|------|--------|
| FUL-INFRA-001 | Provision compliant Fulcrum roles on both inference minis | devops-engineer | 5 | A | ✅ Completed |
| FUL-PLAT-001 | Install the append-only Fulcrum ledger contract | mastra-implementer | 5 | A | ✅ Completed |
| FUL-INFRA-002 | Embed the Fulcrum LiteLLM router in the platform image | devops-engineer | 5 | B | ⬜ Pending |
| FUL-PLAT-002 | Decide deterministic claim admission | mastra-implementer | 5 | B | ⬜ Pending |
| FUL-PLAT-005 | Compile the versioned Fulcrum mission contract | mastra-implementer | 3 | B | ⬜ Pending |
| FUL-PLAT-003 | Enforce provenance independence | mastra-implementer | 3 | C | ⬜ Pending |
| FUL-PLAT-006 | Retrieve one governed corpus fetch artifact | mastra-implementer | 5 | C | ⬜ Pending |
| FUL-PLAT-007 | Attest every Fulcrum inference call from router-truthful metadata | mastra-implementer | 5 | C | ⬜ Pending |
| FUL-PLAT-004 | Compute the deterministic belief score | mastra-implementer | 3 | D | ⬜ Pending |
| FUL-PLAT-008 | Execute the typed Fulcrum cycle | mastra-implementer | 8 | E | ⬜ Pending |
| FUL-PLAT-009 | Commit the cycle atomically and replay safely | mastra-implementer | 5 | F | ⬜ Pending |
| FUL-PLAT-010 | Render the committed candidate dossier | mastra-implementer | 3 | G | ⬜ Pending |
| FUL-PLAT-011 | Publish and embed the dossier idempotently | mastra-implementer | 3 | H | ⬜ Pending |
| FUL-PLAT-012 | Return the committed dossier through the Fulcrum CLI | mastra-implementer | 3 | I | ⬜ Pending |
| FUL-INFRA-003 | Verify the dossier with real-service playback and evals | devops-engineer | 8 | J | ⬜ Pending |
| FUL-FIX-001 | Freeze admitted evidence and bind content_hash to the text it hashes | mastra-implementer | 5 | R1 | ✅ Completed |
| FUL-FIX-020 | Detect a declared model that no node actually serves | devops-engineer | 5 | R1 | ✅ Completed |
| FUL-FIX-002 | Guard the Fulcrum ledger against TRUNCATE with an explicit session opt-in | mastra-implementer | 5 | R2 | ✅ Completed |
| FUL-FIX-021 | Arbitrate the :8003 model-dir bind so the provisioned substrate survives a fleet start | devops-engineer | 5 | R2 | ✅ Completed |
| FUL-FIX-003 | Isolate the Fulcrum integration lane so a real regression is not a known flake | mastra-implementer | 8 | R3 | ✅ Completed |
| FUL-FIX-004 | Make every Fulcrum platform suite fail closed instead of skipping to green | mastra-implementer | 3 | R4 | ✅ Completed |
| FUL-FIX-005 | Ingest a pinned public-record corpus with origin provenance and embedded passages | mastra-implementer | 5 | RC1 | ⬜ Pending |
| FUL-FIX-006 | Retire a failed mission run's idempotency key through a supported operator command | mastra-implementer | 2 | RC2 | ⬜ Pending |
| FUL-FIX-022 | Move the passed sprint-03 second-mission gate and the Fulcrum alias RED test off canned claims | devops-engineer | 3 | RC8 | ⬜ Pending |
| FUL-FIX-024 | Isolate the integration lane on one private Postgres cluster per run | mastra-implementer | 6 | RC0 | ⬜ Pending |
| FUL-FIX-023 | Refuse mission-table truncation outside the integration lane's private cluster | mastra-implementer | 2 | RC1 | ⬜ Pending |
| FUL-OPS-001 | BLOCKED-ON-OPERATOR-PUSH: verify a CI integration runner and dispatch ci-integration.yml before relying on the lane | operator | 1 | OPS | ⬜ Pending |

**Waves:** A(2) → B(3) → C(3) → D(1) → E(1) → F(1) → G(1) → H(1) → I(1) → J(1) — 10 waves over 15 tasks
**Remediation waves:** R1(2) → R2(2) → R3(1) → R4(1) — 4 waves over 6 remedial tasks, strictly sequential
**Reconciliation waves (2026-09-12):** RC0–RC11 over the remaining tasks and FUL-FIX-005, FUL-FIX-006, FUL-FIX-022, FUL-FIX-023, FUL-FIX-024; the gate rerun also requires web-client FIX-GATE06-5 — order, agents, and sprint-04 waits in [FUL01-RECONCILIATION.md](./FUL01-RECONCILIATION.md#execution-waves)
**Total:** 69 points + 31 remedial = 100 points

## Capability Coverage

- **CAP-COMMIT-01** — One legal mission invocation produces a complete transactional cycle result, while budget failure and idempotent replay produce explicit non-partial outcomes.
- **CAP-INFER-01** — The cycle uses the image-local router and only divergent, convergent, and embed across the minis, with actual serving identity proven from response headers plus `/model/info`.
- **CAP-EVIDENCE-01** — A named corpus fetch artifact becomes an exact verified quote, recorded admission decision, independence result, and deterministic version-stamped score.
- **CAP-PUBLISH-01** — The committed dossier is generated, idempotently published through the inherited document path, embedded at 1024 dimensions, and marked self-sourced for later retrieval.

## Source Coverage

- `README.md`
- `00-overview.md`
- `01-scope.md`
- `02-roles.md`
- `03-functional-groups.md`
- `04-uc-lis.md`: UC-LIS-01, UC-LIS-02
- `05-uc-cyc.md`: UC-CYC-01, UC-CYC-04
- `06-uc-led.md`: UC-LED-02, UC-LED-03, UC-LED-04, UC-LED-05
- `08-team-contributions.md`: Mastra/backend and devops/inference contributions
- `09-technical-requirements/00-architecture-decisions.md`
- `09-technical-requirements/01-architecture-posture.md`
- `09-technical-requirements/02-system-components.md`
- `09-technical-requirements/03-data-schema.md`
- `09-technical-requirements/04-api-design.md`
- `09-technical-requirements/05-architecture-diagram.md`
- `09-technical-requirements/06-external-dependencies.md`
- `09-technical-requirements/07-technical-risks.md`
- `09-technical-requirements/08-capability-chains.md`: CAP-COMMIT-01, CAP-INFER-01, CAP-EVIDENCE-01, CAP-PUBLISH-01
- `09-technical-requirements/09-e2e-testing.md`
- `09-technical-requirements/README.md`
- `10-e2e-testing-criteria.md`: T-LIS-001 through T-LIS-008, T-LIS-022, T-LIS-027; T-CYC-001 through T-CYC-005, T-CYC-014 through T-CYC-017; T-LED-006 through T-LED-022

## Blocks

- Blocks: Sprint 02, Sprint 03, Sprint 04, Sprint 05
- Dependent on: None

## Task Detail Files

Generated by `/kb-sprint-tasks-plan` on 2026-08-28T06:06:27Z — 15 tasks, 75 ACs, 122 TCs,
197 tracked requirements. Fakeability audit: `validate_scenario` exit 0, 75 scenarios, 0 violations.

- FUL-INFRA-001-provision-compliant-fulcrum-roles-on-both-inference-minis.md
- FUL-PLAT-001-install-the-append-only-fulcrum-ledger-contract.md
- FUL-INFRA-002-embed-the-fulcrum-litellm-router-in-the-platform-image.md
- FUL-PLAT-002-decide-deterministic-claim-admission.md
- FUL-PLAT-005-compile-the-versioned-fulcrum-mission-contract.md
- FUL-PLAT-003-enforce-provenance-independence.md
- FUL-PLAT-006-retrieve-one-governed-corpus-fetch-artifact.md
- FUL-PLAT-007-attest-every-fulcrum-inference-call-from-router-truthful-metadata.md
- FUL-PLAT-004-compute-the-deterministic-belief-score.md
- FUL-PLAT-008-execute-the-typed-fulcrum-cycle.md
- FUL-PLAT-009-commit-the-cycle-atomically-and-replay-safely.md
- FUL-PLAT-010-render-the-committed-candidate-dossier.md
- FUL-PLAT-011-publish-and-embed-the-dossier-idempotently.md
- FUL-PLAT-012-return-the-committed-dossier-through-the-fulcrum-cli.md
- FUL-INFRA-003-verify-the-dossier-with-real-service-playback-and-evals.md
- FUL-FIX-005-ingest-a-pinned-public-record-corpus-with-origin-provenance-and-embedded-passages.md (reconciliation)
- FUL-FIX-006-retire-a-failed-mission-run-idempotency-key-through-a-supported-operator-command.md (reconciliation)
- FUL-FIX-022-move-the-passed-sprint-03-second-mission-gate-and-the-fulcrum-alias-red-test-off-canned-claims.md (reconciliation)
- FUL-FIX-024-isolate-the-integration-lane-on-one-private-postgres-cluster-per-run.md (reconciliation cycle 3)
- FUL-FIX-023-refuse-mission-table-truncation-outside-the-integration-lane-private-cluster.md (reconciliation cycle 3)
- FUL-OPS-001-verify-a-ci-integration-runner-and-dispatch-ci-integration-before-relying-on-the-lane.md (reconciliation cycle 5; operator follow-up)
- FUL01-RECONCILIATION.md (reconciliation of pending tasks, 2026-09-12)

### Planning notes carried forward

- `packages/platform/src/cli/holo.ts` is written by four tasks in waves A, B, I and J — sequential,
  never parallel, but it is a shared 3,800-line file.
- `FUL-PLAT-005` (3 pts) is the only task editing a shared file: it widens `toolGrants` in
  `packages/platform/src/mission/contract.ts` from `z.array(z.never())` to a closed enum so SENSE's
  corpus tool ids become representable. Backward-compatible (five shipped templates pass `[]`), but
  the blast radius is the whole integration lane.
- `packages/platform/src/mission/runtime.ts:342-398` currently verifies a quote against the same
  280-char buffer it sliced the quote from — the anti-fabrication guard cannot fail today, so the
  gate's `Verified quote: true` is presently unearned. Named as an explicit anti-pattern on
  `FUL-PLAT-002` and `FUL-PLAT-006`, with negative controls that go RED on it.
- `judge` stays in the shared platform fleet manifest. `FUL-INFRA-001` publishes a separate, narrower
  Fulcrum vocabulary at `packages/platform/deploy/fleet/fulcrum-roles.json`; ADR-008 forbids `judge`
  for Fulcrum only, and non-Fulcrum platform paths still depend on it.
