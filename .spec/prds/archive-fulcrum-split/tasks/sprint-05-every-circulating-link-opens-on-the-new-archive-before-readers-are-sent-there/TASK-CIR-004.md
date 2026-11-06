# CIR-004 — Archive-mode origin resolver: `/d/<token>` reads the archive instead of the device tunnel

> Sprint: [`sprint-05-every-circulating-link-opens-on-the-new-archive-before-readers-are-sent-there`](./SPRINT.md) · Sequence: 5 · Wave: B
> AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> POINTS: 8 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: nextjs-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

Proposed By: nextjs-planner

## BACKGROUND

**Problem.** The reader always resolves content through the device tunnel origin. It has no path that reads the archive's own D1 and R2.

**Why it matters.** Until `/d/<token>` can read the archive, no link can be opened from the cloud archive at all, so the gate cannot run.

**Current.** `lib/public-reader/origin.ts` answers `unavailable` without the CF Access pair and always targets `ORIGIN_BASE_URL`.

**Desired.** When an `ARCHIVE` binding is present, the reader resolves the document and its figures from the archive's D1 and R2; without the binding, behaviour is unchanged.

## CRITICAL CONSTRAINTS (Never tier)

- MUST select archive mode only when the `ARCHIVE` binding is present.
- MUST keep the existing tunnel path byte-identical when the binding is absent.
- MUST read the document by `share_token` and serve its own stored body, title and figures.
- NEVER fall back silently from archive mode to the tunnel when an archive read fails; surface the failure.
- NEVER write to the archive from a read path.

## SPECIFICATION

**Objective.** A reader bound to the archive serves `/d/<token>` from the archive's own data.

**Success state.** With the binding, a live token renders its archive document; without it, the existing tunnel render is unchanged.

## ACCEPTANCE CRITERIA

### AC-1 — Archive mode serves the token's own document from D1 [PRIMARY]

**GIVEN** a worker with the ARCHIVE binding and a live token in archive D1

**WHEN** `/d/<token>` is requested

**THEN** the page shows that document's title and body from the archive

**Verify:** `pnpm -C packages/web exec playwright test e2e/sprint-05/archive-origin.spec.ts`

**Scenario summary:** must observe: the title and body match archive D1; must not observe / negative control: an unknown token does not silently render another document.

### AC-2 — Without the binding the tunnel path is unchanged

**GIVEN** a worker without the ARCHIVE binding

**WHEN** `/d/<token>` is requested

**THEN** the existing tunnel behaviour is observed unchanged

**Verify:** `pnpm -C packages/web exec playwright test e2e/sprint-05/archive-origin.spec.ts`

**Scenario summary:** must observe: the tunnel path is used; must not observe / negative control: archive mode is not entered.

## TEST CRITERIA

| ID | Statement | AC |
|---|---|---|
| TC-1 | Archive binding present renders the archive document. | AC-1 |
| TC-2 | Archive binding absent uses the tunnel path. | AC-2 |

## READING LIST

- `packages/web/lib/public-reader/origin.ts`
- `packages/web/app/(public)/d/[token]/page.tsx`
- `packages/archive/migrations/0001_door_v1.sql`

## GUARDRAILS

**WRITE-ALLOWED:**
- `packages/web/lib/public-reader/origin.ts`
- `packages/web/lib/public-reader/render.ts`
- `packages/web/e2e/sprint-05/archive-origin.spec.ts`

**WRITE-PROHIBITED:**
- `packages/archive/**`
- `packages/platform/**`

## CODE PATTERN

Branch on the binding inside `origin.ts`'s resolve function; keep the tunnel branch as the existing code path.

## AGENT INSTRUCTIONS

1. Write the failing test named in the first AC's **Verify** line; run it and confirm it fails for the stated reason.
2. Implement the smallest change that makes the primary AC pass.
3. Make each remaining AC's test pass, one at a time.
4. Run the full verify command and paste its exit code in the handoff.

## VERIFICATION GATES

- `pnpm -C packages/web exec playwright test e2e/sprint-05/archive-origin.spec.ts`

## AGENT ASSIGNMENT

planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
Rationale: the feature lives in this suite's package, so its planner owns the contract and its reviewer validates the proof.

## DEPENDENCIES

- **Depends on:** CIR-003 (staging binding)
- **Blocks:** see SPRINT.md dependency waves

## NOTES

8 points: two render paths plus the binding switch.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "CIR-004",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "guardrails": {
    "write_allowed": [
      "packages/web/lib/public-reader/origin.ts",
      "packages/web/lib/public-reader/render.ts",
      "packages/web/e2e/sprint-05/archive-origin.spec.ts"
    ],
    "write_prohibited": [
      "packages/archive/**",
      "packages/platform/**"
    ]
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "text": "Archive mode serves the token's own document from D1",
      "verify": "pnpm -C packages/web exec playwright test e2e/sprint-05/archive-origin.spec.ts",
      "scenario": {
        "must_observe": "the title and body match archive D1",
        "must_not_observe": "an unknown token does not silently render another document",
        "negative_control": "an unknown token does not silently render another document"
      }
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "text": "Without the binding the tunnel path is unchanged",
      "verify": "pnpm -C packages/web exec playwright test e2e/sprint-05/archive-origin.spec.ts",
      "scenario": {
        "must_observe": "the tunnel path is used",
        "must_not_observe": "archive mode is not entered",
        "negative_control": "archive mode is not entered"
      }
    }
  ]
}
-->
