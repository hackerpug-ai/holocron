# CIR-001 — The operator link list: every live and withdrawn token from the archive's own share state

> Sprint: [`sprint-05-every-circulating-link-opens-on-the-new-archive-before-readers-are-sent-there`](./SPRINT.md) · Sequence: 5 · Wave: A
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 3 · TYPE: INFRA · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: skipped · RED_GREEN_REQUIRED: no

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** There is no subcommand that lists every public link with its live or withdrawn status. The operator cannot know the set the check must cover.

**Why it matters.** A link left off the list is never checked, and its reader meets a broken page after the switch with nobody having looked.

**Current.** `holo` has no `reader:` group for listing links; share state is only reachable by ad-hoc SQL against `documents.share_token`.

**Desired.** `holo reader:list-links --env <env>` prints one line per link with token, title and `live` or `withdrawn`, built from the archive's own share state.

## CRITICAL CONSTRAINTS (Never tier)

- MUST read share state from D1 (`documents.share_token`, `documents.is_public`) and never from a record of recent shares.
- MUST list a withdrawn link as `withdrawn`, never omit it and never print it as `live`.
- MUST exit 0 with a count line; exit 4 with a named error when the database is unreachable.
- NEVER write, share or withdraw any link: the command is read-only.

## SPECIFICATION

**Objective.** A single command lists every public link with its status.

**Success state.** `holo reader:list-links --env rehearsal` prints every link once with a status, and exits 0.

## ACCEPTANCE CRITERIA

### AC-1 — Every link in the archive's share state appears once with a status [PRIMARY]

**GIVEN** the rehearsal archive holds live and withdrawn links

**WHEN** the operator runs `holo reader:list-links --env rehearsal`

**THEN** each token appears exactly once with its title and `live` or `withdrawn`, and the last line reports the count

**Verify:** `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-05/reader-list-links.test.ts`

**Scenario summary:** must observe: a live token prints `live`, a withdrawn token prints `withdrawn`, no token is omitted; must not observe / negative control: an empty share state prints `0 links` and exits 0, not an error.

## TEST CRITERIA

| ID | Statement | AC |
|---|---|---|
| TC-1 | A live token prints `live`. | AC-1 |
| TC-2 | A withdrawn token prints `withdrawn`. | AC-1 |
| TC-3 | An empty share state prints `0 links` and exits 0. | AC-1 |

## READING LIST

- `packages/platform/src/cli/holo.ts`
- `packages/archive/migrations/0001_door_v1.sql`

## GUARDRAILS

**WRITE-ALLOWED:**
- `packages/platform/src/cli/holo.ts`
- `packages/platform/tests/integration/sprint-05/reader-list-links.test.ts`

**WRITE-PROHIBITED:**
- `packages/web/**`
- `packages/archive/migrations/**`

## CODE PATTERN

Mirror the self-parsing `clients` group in `holo.ts` (its `case 'clients …'` dispatch) rather than adding to `parseArgs`.

## AGENT INSTRUCTIONS

1. Write the failing test named in the first AC's **Verify** line; run it and confirm it fails for the stated reason.
2. Implement the smallest change that makes the primary AC pass.
3. Make each remaining AC's test pass, one at a time.
4. Run the full verify command and paste its exit code in the handoff.

## VERIFICATION GATES

- `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-05/reader-list-links.test.ts`

## AGENT ASSIGNMENT

planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
Rationale: the infra lives in this suite's package, so its planner owns the contract and its reviewer validates the proof.

## DEPENDENCIES

- **Depends on:** none
- **Blocks:** see SPRINT.md dependency waves

## NOTES

Read-only. The list is the input to CIR-002.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "CIR-001",
  "tdd_mode": "skipped",
  "verification_policy": {
    "requires_tests": false,
    "requires_red_evidence": false,
    "requires_seeded_evidence": false
  },
  "guardrails": {
    "write_allowed": [
      "packages/platform/src/cli/holo.ts",
      "packages/platform/tests/integration/sprint-05/reader-list-links.test.ts"
    ],
    "write_prohibited": [
      "packages/web/**",
      "packages/archive/migrations/**"
    ]
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "text": "Every link in the archive's share state appears once with a status",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-05/reader-list-links.test.ts",
      "scenario": {
        "must_observe": "a live token prints `live`, a withdrawn token prints `withdrawn`, no token is omitted",
        "must_not_observe": "an empty share state prints `0 links` and exits 0, not an error",
        "negative_control": "an empty share state prints `0 links` and exits 0, not an error"
      }
    }
  ]
}
-->
