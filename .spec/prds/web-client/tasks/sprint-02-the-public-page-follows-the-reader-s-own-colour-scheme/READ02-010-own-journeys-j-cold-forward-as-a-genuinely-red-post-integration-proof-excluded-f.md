# Task READ02-010: Own journeys/j-cold-forward as a genuinely-red post-integration proof, quarantined from the green suite by one harness flag
> Status: ✅ Completed
> Commit: 0d69ebcf (reviewed APPROVED; merged to main)
> Sprint: [Sprint 02](./SPRINT.md)

## What this does

`playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep "journeys/j-cold-forward"` exits non-zero with a failure naming an unbuilt capability, while `pnpm e2e:web` still reports 0 failed and 0 skipped and `playwright test --list` still shows exactly two projects.

## Why

Give the locked journey a real owner now, so it is proved rather than deferred, while keeping the green suite green: the journey fails on demand as a legible statement of what is not built yet, and is invisible to `pnpm e2e:web` until it can pass.

## How to verify

`python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py`

## Scope

- packages/web/e2e/j-cold-forward.spec.ts (NEW)
- scripts/lib/e2e-web/harness.mjs (MODIFY)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 02](./SPRINT.md)
> Status: Backlog
> Assignee: `nextjs-implementer`
> Priority: P1
> Points: 5
> Wave: D
> Task type: TEST
> Proposed by: `nextjs-planner`
> TDD mode: `red_first`
> RED/GREEN required: yes

> **Dark task.** The proof this task delivers is a FAILING run, which no human test step can honestly assert without invoking a test suite wholesale — the exact defect Sprint 01 shipped in its steps 9/32/33. Human step 21 exercises the containment half (the suite stays 0 failed / 0 skipped and the project list stays two), which is the part a stranger can actually observe.

## Critical constraints

- **MUST:** Author all ten journey steps as real assertions inside a single test whose name is exactly `journeys/j-cold-forward`.
- **MUST:** Insert `"--grep-invert=^journeys/"` into the `playwrightArgs` literal in `scripts/lib/e2e-web/harness.mjs` at the Gate 8 block, immediately after `"--project=webkit"` and before the `...options.playwrightExtra` spread. That array is a literal followed by the spread, so the insertion is a one-liner.
- **MUST:** Add a comment above that flag naming the condition for its removal: the flag comes out once Sprint 03 (unfurl metadata), Sprint 04 (heading anchors and the progress signal) AND the SHARE sprint that wires the real Library unshare toggle have all landed — at which point the journey goes green and belongs in the default suite.
- **MUST:** Use `storageState: { cookies: [], origins: [] }` for every empty-context step. It is the only legal empty-context form under the surface policy.
- **MUST:** Assert journey step 4's background luminance from `[data-public-surface]`.
- **MUST:** Run the WebKit iPhone steps under the same viewport and colour scheme the scenario names: 390x844, `colorScheme: 'light'`.
- **NEVER:** NEVER use `test.skip`, `test.fixme` or `test.fail`, and never invert an assertion. All are banned patterns in `.spec/e2e-policy/surface.json`, and any of them would make the run exit 0, destroying the `--expect red` proof this task exists to provide.
- **NEVER:** NEVER add a third Playwright project or a `testIgnore` entry. That would amend Sprint 01 WEB-008 AC-1 to buy nothing `--grep-invert` does not already buy.
- **NEVER:** NEVER add `retries` or a `webServer` block to `playwright.config.ts`; that file is outside this task's write scope.
- **NEVER:** NEVER read `document.body` as a colour oracle in any step.
- **NEVER:** NEVER weaken a step so the journey passes early. This test is SUPPOSED to fail today; a green run before Sprints 03, 04 and SHARE land means an assertion has been softened.
- **STRICTLY:** One new spec file plus exactly one inserted array element and its comment in the harness. No other harness behaviour changes.

## Specification

**Objective:** Give the locked journey a real owner now, so it is proved rather than deferred, while keeping the green suite green: the journey fails on demand as a legible statement of what is not built yet, and is invisible to `pnpm e2e:web` until it can pass.

**Success state:** `playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep "journeys/j-cold-forward"` exits non-zero with a failure naming an unbuilt capability, while `pnpm e2e:web` still reports 0 failed and 0 skipped and `playwright test --list` still shows exactly two projects.

## Done when

- [ ] AC-1: GIVEN `packages/web/e2e/j-cold-forward.spec.ts` WHEN it is read THEN it declares one test named exactly `journeys/j-cold-forward`, contains assertions for all ten journey steps, and contains no occurrence of `test.skip`, `test.fixme`, `test.fail` or an inverted assertion
- [ ] AC-2: GIVEN `scripts/lib/e2e-web/harness.mjs` WHEN its Gate 8 `playwrightArgs` array is read THEN it contains `--grep-invert=^journeys/` positioned after `--project=webkit`, carries a comment naming Sprints 03, 04 and the SHARE sprint as the removal condition, and introduces no third project and no `testIgnore`
- [ ] AC-3: GIVEN the harness change and the new spec WHEN `pnpm e2e:web` runs against the seeded stack and `playwright test --list` is invoked THEN the suite reports 0 failed and 0 skipped, and the listing shows exactly the projects `chromium` and `webkit`
- [ ] AC-4: GIVEN the built Worker and the seeded document WHEN the journey's own verify command is run THEN it exits non-zero and the failure identifies an unbuilt capability rather than a fixture or configuration error
- [ ] AC-5: GIVEN the same run WHEN its per-step output is read THEN journey steps 1, 4 and 5 have passed before the first failure — the legacy token resolving with the Postgres title in raw HTML, the light-mode surface with no horizontal scroll and no `Set-Cookie`, and provenance present with zero gate affordances inside the viewport
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Acceptance criteria

### AC-1: The journey spec exists with all ten steps asserted honestly [PRIMARY]

- **GIVEN:** `packages/web/e2e/j-cold-forward.spec.ts`
- **WHEN:** it is read
- **THEN:** it declares one test named exactly `journeys/j-cold-forward`, contains assertions for all ten journey steps, and contains no occurrence of `test.skip`, `test.fixme`, `test.fail` or an inverted assertion
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-2: The harness quarantines it by title, not by project

- **GIVEN:** `scripts/lib/e2e-web/harness.mjs`
- **WHEN:** its Gate 8 `playwrightArgs` array is read
- **THEN:** it contains `--grep-invert=^journeys/` positioned after `--project=webkit`, carries a comment naming Sprints 03, 04 and the SHARE sprint as the removal condition, and introduces no third project and no `testIgnore`
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-3: The green suite is unchanged

- **GIVEN:** the harness change and the new spec
- **WHEN:** `pnpm e2e:web` runs against the seeded stack and `playwright test --list` is invoked
- **THEN:** the suite reports 0 failed and 0 skipped, and the listing shows exactly the projects `chromium` and `webkit`
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-4: The journey fails on demand, for a named reason

- **GIVEN:** the built Worker and the seeded document
- **WHEN:** the journey's own verify command is run
- **THEN:** it exits non-zero and the failure identifies an unbuilt capability rather than a fixture or configuration error
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-5: The steps this sprint delivers do pass

- **GIVEN:** the same run
- **WHEN:** its per-step output is read
- **THEN:** journey steps 1, 4 and 5 have passed before the first failure — the legacy token resolving with the Postgres title in raw HTML, the light-mode surface with no horizontal scroll and no `Set-Cookie`, and provenance present with zero gate affordances inside the viewport
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

## Test criteria

| ID | Statement | Maps to | Verify |
|---|---|---|---|
| TC-1 |  | AC-1 | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py` |
| TC-2 |  | AC-2 | `node -e "const s=require('fs').readFileSync('scripts/lib/e2e-web/harness.mjs','utf8'); const i=s.indexOf('--project=webkit'), j=s.indexOf('--grep-invert=^journeys/'); process.exit(j>i && !s.includes('--project=journeys') ? 0 : 1)"` |
| TC-3 |  | AC-3 | `pnpm e2e:web && pnpm --filter @holocron/web exec playwright test --list` |
| TC-4 |  | AC-4, AC-5 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep "journeys/j-cold-forward"` |

## Reading list

- .spec/scenarios/journeys/j-cold-forward.scenario.md — the ten steps and their assertions, verbatim; also its Lifecycle section, which is incomplete (see notes)
- scripts/lib/e2e-web/harness.mjs — the Gate 8 block where `playwrightArgs` is a literal array followed by `...options.playwrightExtra`; the insertion point
- packages/web/components/ReadingProgressRail.tsx — a CSS scroll-timeline fill marked `aria-hidden` with NO data attribute, which is why journey step 6 cannot pass yet
- packages/web/components/organisms/DocumentBody.tsx — overrides `h2` only, and `HeadingAnchor` emits no clipboard affordance, which is why step 9 cannot pass yet
- packages/web/app/(app)/layout.tsx — `getShellData()` is a documented TODO placeholder with no tRPC router, which is why step 10 cannot pass yet
- .spec/e2e-policy/surface.json — the banned patterns this spec must not contain
- packages/web/e2e/reference-flow.spec.ts — the Sprint 01 flow this journey extends rather than repeats

## Guardrails

**WRITE-ALLOWED**

- packages/web/e2e/j-cold-forward.spec.ts (NEW)
- scripts/lib/e2e-web/harness.mjs (MODIFY)

**WRITE-PROHIBITED**

- packages/web/playwright.config.ts
- packages/web/app/**
- packages/web/components/**
- packages/web/styles/**
- packages/platform/**
- .spec/scenarios/**
- .spec/e2e-policy/**

## Design

The design problem is a three-way collision: the journey proof requires a genuinely failing run, Sprint 01 step 32 pins `pnpm e2e:web` at 0 failed and 0 skipped, and Sprint 01 WEB-008 AC-1 pins the project list at exactly two. `test.fail()` was rejected because it exits 0 and yields no red proof; `test.fixme` was rejected because it reports as skipped; a third `journeys` project was rejected because it changes `playwright test --list` and forces an amendment to an accepted AC. `--grep-invert` satisfies all three at once for one inserted array element: it filters at collection, so the quarantined test is neither run nor counted, the project list is untouched, and the same file still fails on demand when invoked directly. Quarantining by TITLE rather than by path is what makes the one-line version possible, and it is why the title, the verify `--grep` and the harness `--grep-invert` are documented as a single coupled string.

## Boundary contracts

- The test function name is `journeys/j-cold-forward` VERBATIM, slash included, and the harness exclusion pattern `^journeys/` matches on that title. The title, the `--grep` in the verify command and the `--grep-invert` in the harness are one coupled string that must agree in three places. Renaming any one of them breaks both the journey proof and the suite quarantine.
- Sprint 01 human gate step 32 (`pnpm e2e:web` reports 0 failed and 0 skipped) and Sprint 01 WEB-008 AC-1 (`playwright test --list` exposes exactly `chromium` and `webkit`) must both remain true after this task. `--grep-invert` filters at COLLECTION, so the quarantined tests count as neither failed nor skipped, and no third project is introduced.
- Sprints 03 and 04 inherit journey steps 2, 3, 6 and 9 and must flip them from red to green. Step 10 additionally blocks on a SHARE sprint, not on 03 or 04 — see notes.
- Journey step 4's luminance assertion targets `[data-public-surface]`, never `body`.

## Evidence gates

- `pnpm --filter @holocron/web exec playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep "journeys/j-cold-forward"` exits NON-ZERO, with steps 1, 4 and 5 passed and the first failure at step 2 reporting zero `og:title` elements
- `pnpm e2e:web` exits 0 reporting 0 failed and 0 skipped, with no `j-cold-forward` line in its output
- `pnpm --filter @holocron/web exec playwright test --list` names exactly `chromium` and `webkit`
- `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py` finds no banned pattern and no banned oracle in the new spec
- `grep -c 'body' packages/web/e2e/j-cold-forward.spec.ts` shows no use of `body` as a colour oracle in step 4

## Review criteria

- Every AC has real RED evidence and independently reproducible GREEN evidence.
- Tests exercise the named real service and fail if that integration breaks.
- No core behavior is mocked, stubbed, skipped, or replaced with test-only instrumentation.
- The implementation stays within WRITE-ALLOWED and preserves every critical constraint.
- The reviewer records `APPROVED` or actionable `NEEDS_FIXES` findings tied to evidence.

## Dependencies

### Depends on

- READ02-002
- DESIGN-007

### Blocks

- none

## Notes

- The journey scenario's own Lifecycle section is INCOMPLETE and this should be corrected at source. It states the journey turns green when UC-READ-03 and UC-READ-04 land. Steps 2 and 3 do need UC-READ-03 and step 9 does need UC-READ-04, both correct. But step 6 asserts `data-progress <= 0.02` at top and `>= 0.98` at bottom on the progress rail, and `ReadingProgressRail.tsx` has no data attribute of any kind — it is a pure CSS scroll-timeline fill marked `aria-hidden` — so satisfying it requires a machine-readable progress signal that UC-READ-04's AC-3 does not obviously require. And step 10 requires the operator to withdraw the document through the real Library toggle, which is UC-SHARE territory, not UC-READ: `app/(app)/library/page.tsx` exists but the `(app)` layout's `getShellData()` is a documented TODO placeholder with no tRPC router anywhere in the repo. So this journey CANNOT turn green at the end of the READ sprints under any circumstance, and the `--grep-invert` flag's removal is gated on three sprints, not two. The harness comment names all three for that reason.

- The AC tier is `unit` because the coverage checker permits only `unit` or a locked-flow-bound e2e criterion on acceptance criteria, and this task's flow is proved through `journey_proofs` rather than through an AC — binding a journey id as a task-local `flow_ref` fires `FLOW_REF_SCOPE_MISMATCH`. TC-3 and TC-4 at e2e tier are the binding proofs.

- This task is the one place in the sprint where a NON-ZERO exit code is the success condition. Anyone running it in CI or in a fix loop should read the verification gates before 'fixing' the failure — a green journey before Sprints 03, 04 and SHARE land means an assertion was softened, which is a regression, not progress.

### PRD references

- 06-uc-read.md — UC-READ-01 through UC-READ-06
- 10-technical-requirements/10-routing.md
- 11-e2e-testing-criteria.md

### Capabilities

- CAP-AUTH-02

### Coding standards

- One `test()` containing ten `test.step()` blocks, so the per-step pass/fail record required by AC-5 is legible in the report without splitting the journey into ten tests (which would break the single-title grep contract).
- Each step's assertion message names the capability it is waiting on and the sprint that delivers it, so a failure reads as a roadmap entry rather than a defect.
- Never use a bare `expect(x).toBeTruthy()` where the real assertion is a count or a measurement — report the number.
- The harness edit is one array element plus one comment. Do not refactor the surrounding block.

</details>

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "READ02-010",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "seeded-legacy-token-document": {
      "description": "`share-e2e-long` published and served by the built Worker, reachable at a `/d/<token>` URL of the pre-rewrite shape",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --reset` writes the row with title, published_at and body (PLAT-005)",
        "`pnpm --filter @holocron/web build:worker` then `dev:worker` serves it on 127.0.0.1:8788",
        "`documents.title` is `Edge Inference Cost Curves` and is the sole source of the rendered page title"
      ]
    },
    "empty-browser-context": {
      "description": "A WebKit iPhone-14 context at 390x844, `colorScheme: 'light'`, with zero cookies and zero storage entries",
      "seed_method": "browser-context",
      "records": [
        "`storageState: { cookies: [], origins: [] }`"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN `packages/web/e2e/j-cold-forward.spec.ts` WHEN it is read THEN it declares one test named exactly `journeys/j-cold-forward`, contains assertions for all ten journey steps, and contains no occurrence of `test.skip`, `test.fixme`, `test.fail` or an inverted assertion",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN `scripts/lib/e2e-web/harness.mjs` WHEN its Gate 8 `playwrightArgs` array is read THEN it contains `--grep-invert=^journeys/` positioned after `--project=webkit`, carries a comment naming Sprints 03, 04 and the SHARE sprint as the removal condition, and introduces no third project and no `testIgnore`",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the harness change and the new spec WHEN `pnpm e2e:web` runs against the seeded stack and `playwright test --list` is invoked THEN the suite reports 0 failed and 0 skipped, and the listing shows exactly the projects `chromium` and `webkit`",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the built Worker and the seeded document WHEN the journey's own verify command is run THEN it exits non-zero and the failure identifies an unbuilt capability rather than a fixture or configuration error",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-5",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the same run WHEN its per-step output is read THEN journey steps 1, 4 and 5 have passed before the first failure \u2014 the legacy token resolving with the Postgres title in raw HTML, the light-mode surface with no horizontal scroll and no `Set-Cookie`, and provenance present with zero gate affordances inside the viewport",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-1",
      "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-2",
      "verify": "node -e \"const s=require('fs').readFileSync('scripts/lib/e2e-web/harness.mjs','utf8'); const i=s.indexOf('--project=webkit'), j=s.indexOf('--grep-invert=^journeys/'); process.exit(j>i && !s.includes('--project=journeys') ? 0 : 1)\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-3",
      "verify": "pnpm e2e:web && pnpm --filter @holocron/web exec playwright test --list"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-4, AC-5",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep \"journeys/j-cold-forward\""
    }
  ]
}
-->
