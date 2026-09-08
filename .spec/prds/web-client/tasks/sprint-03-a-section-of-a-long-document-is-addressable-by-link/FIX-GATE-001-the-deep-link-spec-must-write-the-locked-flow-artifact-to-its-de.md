# FIX-GATE-001: The deep-link spec must write the locked flow artifact to its declared path

> **Sprint:** [sprint-03-a-section-of-a-long-document-is-addressable-by-link](./SPRINT.md)
> **Agent:** `nextjs-implementer` · **Type:** FIX · **Points:** 1 · **Wave:** E
> **Status:** ✅ Completed
> **Commit:** f7d96565bf48cbfe70cdb39ee2849dc81d369f77 · **Priority:** P0
> **Proposed By:** orchestrator (gate flow playback, artifact_fresh=false)
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## Specification

**Objective.** The locked human flow
`UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe` declares its
playback artifact as
`.tmp/sprint-03-a-section-of-a-long-document-is-addressable-by-link/e2e-evidence/FLOW-READ04-DEEP-LINK.png`.
`run_flow.py --expect green` fingerprints that exact path before/after the governed playback and
requires it to be created or changed by the run. The landed spec
(`packages/web/e2e/heading-anchor-deep-link.spec.ts`) takes screenshots but only attaches them via
`test.info().attach(...)` into Playwright's ephemeral output tree — the declared artifact never
appears, so the flow's green playback can never satisfy `artifact_fresh`. The sibling spec
`reading-progress-phone.spec.ts` already does this correctly (`attachScreenshot` writing into its
ARTIFACTS_DIR, mirroring the locked phone-flow artifact path).

**Success state.** A green playback of the locked cmd creates/refreshes
`.tmp/sprint-03-a-section-of-a-long-document-is-addressable-by-link/e2e-evidence/FLOW-READ04-DEEP-LINK.png`
on disk (viewport screenshot of the landed heading), with zero changes to any assertion,
locator, or test title.

## Critical constraints

**MUST**
- Write the screenshot with `page.screenshot({ path: ... })` (or the same pattern the phone spec
  uses) at (or after) the AC-1 landing assertion, so the artifact shows the landed state the flow
  proves.
- Keep the declared filename byte-exact.

**NEVER**
- Never weaken, move, rename, or split any existing assertion; never change any test title
  (locked greps bind to them); never change locators or expected values.

**STRICTLY**
- Only `packages/web/e2e/heading-anchor-deep-link.spec.ts` and `.tmp/FIX-GATE-001/**` may change.

## Acceptance criteria

#### AC-1 — A green playback writes the declared artifact

- **TEST_FILE:** `packages/web/e2e/heading-anchor-deep-link.spec.ts`
- **TEST_FUNCTION:** `UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep "UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe"` against the running trunk stack (origin :4111, worker :8788) — then
  `test -f .tmp/sprint-03-a-section-of-a-long-document-is-addressable-by-link/e2e-evidence/FLOW-READ04-DEEP-LINK.png && file ... | grep -q 'PNG image data'`

## Guardrails

- **write_allowed:** `packages/web/e2e/heading-anchor-deep-link.spec.ts`, `.tmp/FIX-GATE-001/**`
- G-1: RED = the artifact path absent after a passing pre-change run; GREEN = present.
- **depends_on:** ['READ04-005']
