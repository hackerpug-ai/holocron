# TASK: FIX-GATE06-4 — Live-zone two-outcome, security-holdout, and canonical-invariance locked flows

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** cloudflare-workers-implementer · **Type:** FEATURE · **Points:** 3 · **Wave:** G
> **Status:** ⬜ Pending
> **Priority:** P0 · **Assignee:** cloudflare-workers-implementer · **Proposed by:** GATE06-AMEND
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does (cycle 2 — RED methods fixed after orchestrator review of e5c825a)

Closes gate steps 23, 24 and 26 with real, read-only, live-zone locked flows. Unchanged from cycle 1:
two ACs bind EDGE-008's already-shipped `token-matrix-live.spec.ts` (one via a one-line title rename to
resolve an id collision with the local flow); the third adds a new canonical-invariance spec. **Changed
this cycle:** `token-matrix-live.spec.ts` gains ONE env-driven base-URL override (production default
unchanged), and every RED method below now works TODAY with the identical `run_cmd` (cycle 1's methods
— a pre-cutover capture, and an incumbent that no longer serves the hostname — do not).

## Why

Cycle 1's RED methods for these three flows were not runnable: a pre-cutover capture cannot match a
`run_cmd`'s `cmd_sha` computed today, and the incumbent no longer serves `docs.holocrnlib.com` at all
(EDGE-007 landed), so "point at the incumbent" is not reproducible. An env-driven base URL with a real
production default resolves this exactly like FIX-GATE06-3's pattern: the locked `run_cmd` never
changes, and RED is captured by exporting a wrong (but real) target in the calling shell first.

## How to verify

- **AC-1:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone"` — exit 0
- **AC-2:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception"` — exit 0 (unchanged from EDGE-008; this AC only ADOPTS ownership)
- **AC-3:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin-live.spec.ts --project=chromium --grep "READ06-CANON/canonical-string-is-stable-on-the-live-zone"` — exit 0

## Scope

**WRITE-ALLOWED:**

- `packages/web/e2e/sprint-06/token-matrix-live.spec.ts (MODIFY — two changes only, zero assertion changes: rename line 240's test title from the old collided id to EDGE-008/the-two-outcome-contract-holds-on-the-live-zone, and change line 52's LIVE_ORIGIN constant to read process.env.GATE06_LIVE_ORIGIN with the same string as its default — see CRITICAL CONSTRAINTS below for the exact before/after)`
- `packages/web/e2e/sprint-06/canonical-origin-live.spec.ts (NEW)`
- `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/EDGE-008-live-zone-token-matrix-contract-sweep-post-cutover-plus-the.md (MODIFY — append an Amendments section recording the rename + env override, matching the sprint's own convention on EDGE-006/EDGE-007)`

**WRITE-PROHIBITED:**

- Any assertion inside `token-matrix-live.spec.ts` — the two changes above are the ONLY diff.
- `packages/web/e2e/sprint-06/token-path-outcomes.spec.ts`, `packages/web/e2e/sprint-06/circulating-links.spec.ts`, `packages/web/e2e/sprint-04/canonical-origin.spec.ts` — untouched.
- Any file not explicitly listed in WRITE-ALLOWED.

## CRITICAL CONSTRAINTS (Never tier)

- The exact two-line diff for `token-matrix-live.spec.ts`, and nothing else:
  - Line 52 before: `const LIVE_ORIGIN = "https://docs.holocrnlib.com";`
    Line 52 after: `const LIVE_ORIGIN = process.env.GATE06_LIVE_ORIGIN?.trim() || "https://docs.holocrnlib.com";`
  - Line 240 before: `test("UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third", async ({`
    Line 240 after: `test("EDGE-008/the-two-outcome-contract-holds-on-the-live-zone", async ({`

- The `GATE06_LIVE_ORIGIN` override MUST have the real production hostname as its default and MUST NOT change any assertion — a spec run with no env at all must behave byte-identically to today's shipped, green EDGE-008 code.

- `canonical-origin-live.spec.ts` MUST use the `request` fixture only (api_client) — no `page.goto` — and MUST read its base URL the same way (`GATE06_LIVE_ORIGIN`, default `https://docs.holocrnlib.com`).

- `canonical-origin-live.spec.ts` MUST use a REAL circulating token read from `.tmp/EDGE-006/zone-baseline.json` (or the sprint's own baseline artifact FIX-GATE06-3 AC-2 writes), never a locally-seeded `share-e2e-%` token.

- NEVER edit a committed file to fake a RED. Every RED below points the SAME `run_cmd` at a different REAL host via an env export in the calling shell, never a hand-edited local copy.

- NEVER open a WAF exception or otherwise touch zone-level Cloudflare configuration from either spec.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — PRIMARY

GIVEN `token-matrix-live.spec.ts`'s two-outcome test currently collides in id with the already-locked
local flow WHEN it is renamed to its own SCENARIO-recorded id and given an env-driven base URL THEN it
is its own locked, RED-capturable flow, proving gate step 26 (and contributing to step 24).

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `EDGE-008/the-two-outcome-contract-holds-on-the-live-zone`
- **TEST_FILE:** `packages/web/e2e/sprint-06/token-matrix-live.spec.ts`
- **TEST_FUNCTION:** `EDGE-008/the-two-outcome-contract-holds-on-the-live-zone`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the real deployed Worker on the live docs.holocrnlib.com hostname, post-cutover
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone"`
- **GATE STEPS:** 26, 24
- **RED:** export `GATE06_LIVE_ORIGIN=https://origin-docs.holocrnlib.com` in the calling shell before running the identical `run_cmd` — a real, Access-protected host with a different route shape; the valid-public case's 200/title assertion fails on a real 403/404, never a crash. Unset afterward.

### AC-2

GIVEN the reachable-surface holdout already passes WHEN it is bound as a locked flow THEN gate steps
24 and 26 are backed by a real, replayable, live-zone security check with zero code change.

- **TDD_STATE:** n/a (adoption only)
- **FLOW_REF:** `EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception`
- **TEST_FILE:** `packages/web/e2e/sprint-06/token-matrix-live.spec.ts`
- **TEST_FUNCTION:** `EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the real deployed Worker on the live zone + Cloudflare's own zone-level edge
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception"`
- **GATE STEPS:** 24, 26
- **RED:** same technique as AC-1 — export `GATE06_LIVE_ORIGIN=https://origin-docs.holocrnlib.com`; the hostile-path sweep's expected 200/404 text/html shapes fail against the real 403 Access response.

### AC-3

GIVEN a real circulating production token WHEN it is requested six spoofed ways against the live
hostname THEN every response carrying a canonical element states the SAME absolute
`https://docs.holocrnlib.com/d/<token>` string.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `READ06-CANON/canonical-string-is-stable-on-the-live-zone`
- **TEST_FILE:** `packages/web/e2e/sprint-06/canonical-origin-live.spec.ts`
- **TEST_FUNCTION:** `READ06-CANON/canonical-string-is-stable-on-the-live-zone`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the real deployed Worker on the live docs.holocrnlib.com hostname, post-cutover
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin-live.spec.ts --project=chromium --grep "READ06-CANON/canonical-string-is-stable-on-the-live-zone"`
- **GATE STEPS:** 23
- **RED:** export `GATE06_LIVE_ORIGIN=https://holocron-web.justin-d51.workers.dev` (the real, permanently-404 preview address post-cutover — FIX-GATE06-3 AC-6's own target) in the calling shell before running the identical `run_cmd` — every request 404s, so no canonical element exists at all, failing the "canonical element present and stable" assertion for a real reason (absence, not reflection). Unset afterward.

## TEST CRITERIA

| ID | Maps to | Boolean statement | Verify |
|----|---------|-------------------|--------|
| TC-1 | AC-1 | `git diff --stat token-matrix-live.spec.ts` shows exactly the title-rename line and the `LIVE_ORIGIN` env-override line changed. | `git diff --stat packages/web/e2e/sprint-06/token-matrix-live.spec.ts` |
| TC-2 | AC-1,AC-2 | Both bound test functions still pass against the live zone, unmodified in assertion. | (each AC's own VERIFY) |
| TC-3 | AC-3 | The new spec's governed surface/coldboot checks pass. | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-06/canonical-origin-live.spec.ts --policy .spec/e2e-policy/surface.json --governed` |
| TC-4 | AC-1,AC-3 | Each RED method above, run against the SAME `run_cmd` with the env override exported, actually fails on the named assertion. | manual capture, logged under `.tmp/sprint-06-.../e2e-evidence/` |

## READING LIST

- `packages/web/e2e/sprint-06/token-matrix-live.spec.ts:52,240,387` — the exact lines this task touches.
- `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/GATE06-AMENDMENT.md` — D1, D5.

## DESIGN

**Pattern.** Same env-override-with-production-default pattern as FIX-GATE06-3, applied to Playwright
specs instead of bun tests. `cmd_sha` never changes; RED is captured by exporting a wrong value in the
shell that plays `run_flow.py`, never by editing the locked `run_cmd` string or a committed file.

## AGENT INSTRUCTIONS (TDD flow per AC)

AC-1: RED is the id-collision itself pre-rename. Make the rename + env-override, confirm the local
flow (`token-path-outcomes.spec.ts`) is untouched and still green, then capture the product-level RED
via the env export above. AC-3: write the failing spec first, capture RED under
`.tmp/sprint-06-.../e2e-evidence/`, then confirm GREEN against the real zone with no env override.

## VERIFICATION GATES

- Each AC's VERIFY command exits 0.
- `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures --step 23 --expect green` (repeat for 24, 26) reports `PASS`.

## REVIEW CRITERIA

- Confirm `token-matrix-live.spec.ts`'s diff is exactly the rename plus the env-override line.
- Confirm `canonical-origin-live.spec.ts` never falls back to a local URL and reads its token from a real baseline artifact.
- Confirm each RED capture used an env export in the shell, never a hand-edited file, and that the export was unset afterward.

## DEPENDENCIES

- **Depends on:** EDGE-005, EDGE-006, EDGE-007, EDGE-008, FIX-GATE06-3 (AC-2's baseline artifact)
- **Blocks:** the sprint's human testing gate reporting a HONEST pass for steps 23, 24, 26

## REQUIREMENT-CONTRACT v1 (machine-readable)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FIX-GATE06-4",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "requirements": [
    {
      "id": "AC-1", "type": "acceptance_criterion", "primary": true,
      "description": "GIVEN token-matrix-live.spec.ts's two-outcome test collides in id with the local flow WHEN renamed and given an env-driven base URL THEN it is its own locked, RED-capturable flow.",
      "flow_ref": "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone",
      "test_file": "packages/web/e2e/sprint-06/token-matrix-live.spec.ts",
      "test_function": "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep \"EDGE-008/the-two-outcome-contract-holds-on-the-live-zone\"",
      "test_tier": "integration", "verification_service": "the real deployed Worker on the live docs.holocrnlib.com hostname, post-cutover",
      "surface_policy": ".spec/e2e-policy/surface.json", "unit_test_justified": null,
      "scenario": {"id": "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone", "primary": true, "test_tier": "integration"}, "maps_to_ac": null
    },
    {
      "id": "AC-2", "type": "acceptance_criterion", "primary": true,
      "description": "GIVEN the reachable-surface holdout already passes WHEN it is bound as a locked flow THEN gate steps 24 and 26 are backed by a real, replayable, live-zone security check with zero code change.",
      "flow_ref": "EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception",
      "test_file": "packages/web/e2e/sprint-06/token-matrix-live.spec.ts",
      "test_function": "EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep \"EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception\"",
      "test_tier": "integration", "verification_service": "the real deployed Worker on the live zone + Cloudflare's own zone-level edge",
      "surface_policy": ".spec/e2e-policy/surface.json", "unit_test_justified": null,
      "scenario": {"id": "EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception", "primary": true, "test_tier": "integration"}, "maps_to_ac": null
    },
    {
      "id": "AC-3", "type": "acceptance_criterion", "primary": true,
      "description": "GIVEN a real circulating production token WHEN it is requested six spoofed ways against the live hostname THEN every response carrying a canonical element states the SAME absolute string.",
      "flow_ref": "READ06-CANON/canonical-string-is-stable-on-the-live-zone",
      "test_file": "packages/web/e2e/sprint-06/canonical-origin-live.spec.ts",
      "test_function": "READ06-CANON/canonical-string-is-stable-on-the-live-zone",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin-live.spec.ts --project=chromium --grep \"READ06-CANON/canonical-string-is-stable-on-the-live-zone\"",
      "test_tier": "integration", "verification_service": "the real deployed Worker on the live docs.holocrnlib.com hostname, post-cutover",
      "surface_policy": ".spec/e2e-policy/surface.json", "unit_test_justified": null,
      "scenario": {"id": "READ06-CANON/canonical-string-is-stable-on-the-live-zone", "primary": true, "test_tier": "integration"}, "maps_to_ac": null
    }
  ]
}
-->
