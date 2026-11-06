# CIR-003 — The staging reader hostname bound to the snapshot-loaded archive

> Sprint: [`sprint-05-every-circulating-link-opens-on-the-new-archive-before-readers-are-sent-there`](./SPRINT.md) · Sequence: 5 · Wave: A
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> POINTS: 5 · TYPE: INFRA · PRIORITY: P0
> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: skipped · RED_GREEN_REQUIRED: no

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

Proposed By: cloudflare-workers-planner

## BACKGROUND

**Problem.** No staging reader exists. The rehearsal hostname answers 404 and `wrangler.jsonc` binds only `SELF`.

**Why it matters.** The gate must be checked before readers are sent to the new archive, so it needs a reader that is bound to the archive but is not the production hostname.

**Current.** `packages/web/wrangler.jsonc` declares only `SELF` and sets `ORIGIN_BASE_URL` to the device tunnel origin.

**Desired.** A `holocron-web-rehearsal` Worker with an `ARCHIVE` service binding to the rehearsal archive, deployed by the repo's own `deploy:preview` path.

## CRITICAL CONSTRAINTS (Never tier)

- MUST add a rehearsal environment with an `ARCHIVE` service binding to the rehearsal archive Worker.
- MUST leave the production environment's `SELF` binding and `ORIGIN_BASE_URL` unchanged.
- MUST fail the deploy with a named error when the ARCHIVE binding is absent.
- NEVER point the staging hostname at production D1 or R2.

## SPECIFICATION

**Objective.** A staging reader hostname exists and is bound to the rehearsal archive.

**Success state.** The rehearsal hostname answers `/d/<token>` and its worker reports the ARCHIVE binding.

## ACCEPTANCE CRITERIA

### AC-1 — The rehearsal environment declares the ARCHIVE binding [PRIMARY]

**GIVEN** the rehearsal environment config

**WHEN** the worker is deployed

**THEN** the deployed worker reports an ARCHIVE service binding and the production environment is unchanged

**Verify:** `pnpm -C packages/web exec playwright test e2e/sprint-05/staging-binding.spec.ts`

**Scenario summary:** must observe: the rehearsal env has ARCHIVE; must not observe / negative control: the production env still has only SELF.

## TEST CRITERIA

| ID | Statement | AC |
|---|---|---|
| TC-1 | The rehearsal env declares ARCHIVE. | AC-1 |
| TC-2 | The production env is unchanged. | AC-1 |

## READING LIST

- `packages/web/wrangler.jsonc`
- `packages/archive/wrangler.jsonc`

## GUARDRAILS

**WRITE-ALLOWED:**
- `packages/web/wrangler.jsonc`
- `packages/web/e2e/sprint-05/staging-binding.spec.ts`

**WRITE-PROHIBITED:**
- `packages/web/app/**`
- `packages/archive/wrangler.jsonc`

## CODE PATTERN

Follow the existing `env.preview` block in `packages/archive/wrangler.jsonc` for a second environment with its own bindings.

## AGENT INSTRUCTIONS

1. Write the failing test named in the first AC's **Verify** line; run it and confirm it fails for the stated reason.
2. Implement the smallest change that makes the primary AC pass.
3. Make each remaining AC's test pass, one at a time.
4. Run the full verify command and paste its exit code in the handoff.

## VERIFICATION GATES

- `pnpm -C packages/web exec playwright test e2e/sprint-05/staging-binding.spec.ts`

## AGENT ASSIGNMENT

planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
Rationale: the infra lives in this suite's package, so its planner owns the contract and its reviewer validates the proof.

## DEPENDENCIES

- **Depends on:** none
- **Blocks:** see SPRINT.md dependency waves

## NOTES

Config only; no product code.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "CIR-003",
  "tdd_mode": "skipped",
  "verification_policy": {
    "requires_tests": false,
    "requires_red_evidence": false,
    "requires_seeded_evidence": false
  },
  "guardrails": {
    "write_allowed": [
      "packages/web/wrangler.jsonc",
      "packages/web/e2e/sprint-05/staging-binding.spec.ts"
    ],
    "write_prohibited": [
      "packages/web/app/**",
      "packages/archive/wrangler.jsonc"
    ]
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "text": "The rehearsal environment declares the ARCHIVE binding",
      "verify": "pnpm -C packages/web exec playwright test e2e/sprint-05/staging-binding.spec.ts",
      "scenario": {
        "must_observe": "the rehearsal env has ARCHIVE",
        "must_not_observe": "the production env still has only SELF",
        "negative_control": "the production env still has only SELF"
      }
    }
  ]
}
-->
