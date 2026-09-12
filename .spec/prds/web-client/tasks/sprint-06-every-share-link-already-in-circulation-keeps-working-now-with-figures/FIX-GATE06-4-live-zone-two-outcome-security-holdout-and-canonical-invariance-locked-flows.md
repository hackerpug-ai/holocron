# TASK: FIX-GATE06-4 — Live-zone two-outcome, security-holdout, and canonical-invariance locked flows

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** cloudflare-workers-implementer · **Type:** FEATURE · **Points:** 3 · **Wave:** G
> **Status:** ⬜ Pending
> **Priority:** P0 · **Assignee:** cloudflare-workers-implementer · **Proposed by:** GATE06-AMEND
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

Closes gate steps 23, 24 and 26 with real, read-only, live-zone locked flows. Two of the three ACs bind EDGE-008's already-shipped `token-matrix-live.spec.ts`; the third adds one small new Playwright spec proving canonical-URL stability under Host/query/fragment/case spoofing on the REAL production hostname (the local `canonical-origin.spec.ts` EDGE-005 shipped only proves this at `127.0.0.1:8788`).

## Why

Gate step 26 explicitly invokes a Playwright spec (`token-matrix-live.spec.ts`) and per GATE06-AMENDMENT.md can only be satisfied through a locked flow, never a plain shell step. Its two-outcome test (`test("UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third", ...)`) is byte-identical in title to the ALREADY-LOCKED local flow #2 in `human-flows.json` — two different flows may never share one id, and the checker requires a locked flow's own id to appear literally in its `run_cmd`'s `--grep` argument, so this collision cannot be resolved by metadata alone. The one-line rename below is the smallest fix that preserves EDGE-008's own assertions untouched while giving the live-zone proof its own, non-colliding identity — matching the id EDGE-008's own SCENARIO block already recorded (`EDGE-008/the-two-outcome-contract-holds-on-the-live-zone`), so this is a rename to what the task always meant, not a new claim.

## How to verify

- **AC-1:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone"` — exit 0
- **AC-2:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception"` — exit 0 (unchanged from EDGE-008; this AC only ADOPTS ownership of the already-passing test as a locked flow)
- **AC-3:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin-live.spec.ts --project=chromium --grep "READ06-CANON/canonical-string-is-stable-on-the-live-zone"` — exit 0

## Scope

**WRITE-ALLOWED:**

- `packages/web/e2e/sprint-06/token-matrix-live.spec.ts (MODIFY — rename ONE test title only: line 240's "UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third" -> "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone"; zero assertion changes)`
- `packages/web/e2e/sprint-06/canonical-origin-live.spec.ts (NEW)`
- `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/EDGE-008-live-zone-token-matrix-contract-sweep-post-cutover-plus-the.md (MODIFY — append an Amendments section recording the rename, matching the sprint's own convention on EDGE-006/EDGE-007; do not touch anything else in that file)`

**WRITE-PROHIBITED:**

- Any assertion inside `token-matrix-live.spec.ts` — title text only
- `packages/web/e2e/sprint-06/token-path-outcomes.spec.ts`, `packages/web/e2e/sprint-06/circulating-links.spec.ts` — untouched, same rule EDGE-008 itself carried
- `packages/web/e2e/sprint-06/canonical-origin.spec.ts` (EDGE-005's LOCAL spec) — read-only reference for the new live spec's pattern, never edited
- Any file not explicitly listed in WRITE-ALLOWED

## CRITICAL CONSTRAINTS (Never tier)

- MUST rename ONLY the string literal test title at line 240 of `token-matrix-live.spec.ts`. No other line in that file may change. Confirm with `git diff --stat` showing exactly one file with a one-line change (plus the EDGE-008 Amendments append).

- `canonical-origin-live.spec.ts` MUST use the `request` fixture only (api_client) — no `page.goto` — matching the governed surface allowlist's `request.get(.../d/share-e2e-` pattern class, and MUST run against `https://docs.holocrnlib.com` literally — no `E2E_BASE_URL`, no localhost fallback.

- `canonical-origin-live.spec.ts` MUST use a REAL circulating token from `.tmp/EDGE-006/zone-baseline.json` (or the sprint's recorded zone baseline), never a locally-seeded `share-e2e-%` token — production and the local seed are different databases (see SPRINT.md's own DECLARED DEVIATION on this point).

- MUST assert the SAME absolute canonical string across all six spoofing variants (bare, trailing slash, `?utm_source=slack`, `#introduction`, upper-cased token, `Host: evil.example`) — matching EDGE-005's local assertion shape, never a request-reflected host.

- NEVER open a WAF exception or otherwise touch zone-level Cloudflare configuration from this spec.

## SPECIFICATION

**Objective.** Every reachable claim in gate steps 23, 24 and 26 is proven by a locked, read-only, live-zone Playwright flow.

**Success state.** All three AC commands above report `1 passed`, and `human-flows.json` gains three flows whose `gate_steps` cover {23, 24, 26} with real evidence under `.tmp/EDGE-008/` and `.tmp/READ06-CANON/`.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — PRIMARY

GIVEN `token-matrix-live.spec.ts`'s two-outcome test currently shares its title with the already-locked local flow WHEN it is renamed to its own SCENARIO-recorded id THEN it can be locked as its OWN flow, proving gate step 26 (and contributing to step 24) against the real production hostname, with zero change to what it asserts.

- **TDD_STATE:** RED → GREEN (RED = the rename has not happened; the id "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone" matches no test today)
- **FLOW_REF:** `EDGE-008/the-two-outcome-contract-holds-on-the-live-zone`
- **TEST_FILE:** `packages/web/e2e/sprint-06/token-matrix-live.spec.ts`
- **TEST_FUNCTION:** `EDGE-008/the-two-outcome-contract-holds-on-the-live-zone`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the real deployed Worker on the live docs.holocrnlib.com hostname, post-cutover
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone"`
- **GATE STEPS:** 26, 24

### AC-2

GIVEN the reachable-surface holdout already passes WHEN it is bound as a locked flow THEN gate steps 24 and 26 are backed by a real, replayable, live-zone security check with zero code change.

- **TDD_STATE:** n/a (adoption only; the test already exists green)
- **FLOW_REF:** `EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception`
- **TEST_FILE:** `packages/web/e2e/sprint-06/token-matrix-live.spec.ts`
- **TEST_FUNCTION:** `EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the real deployed Worker on the live zone + Cloudflare's own zone-level edge
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception"`
- **GATE STEPS:** 24, 26

### AC-3

GIVEN a real circulating production token WHEN it is requested six spoofed ways against the live hostname THEN every response carrying a canonical element states the SAME absolute `https://docs.holocrnlib.com/d/<token>` string — proving gate step 23's canonical-invariance half for real (the "one public hostname" half is FIX-GATE06-3 AC-7's job).

- **TDD_STATE:** RED → GREEN (RED = the file does not exist yet)
- **FLOW_REF:** `READ06-CANON/canonical-string-is-stable-on-the-live-zone`
- **TEST_FILE:** `packages/web/e2e/sprint-06/canonical-origin-live.spec.ts`
- **TEST_FUNCTION:** `READ06-CANON/canonical-string-is-stable-on-the-live-zone`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the real deployed Worker on the live docs.holocrnlib.com hostname, post-cutover
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin-live.spec.ts --project=chromium --grep "READ06-CANON/canonical-string-is-stable-on-the-live-zone"`
- **GATE STEPS:** 23

## TEST CRITERIA

| ID | Maps to | Boolean statement | Verify |
|----|---------|-------------------|--------|
| TC-1 | AC-1 | `git diff --stat` for the rename touches exactly `token-matrix-live.spec.ts` (one line) and the EDGE-008 Amendments append. | `git diff --stat` |
| TC-2 | AC-1,AC-2 | Both bound test functions still pass against the live zone, unmodified in assertion. | (each AC's own VERIFY) |
| TC-3 | AC-3 | The new spec's governed surface/coldboot checks pass. | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-06/canonical-origin-live.spec.ts --policy .spec/e2e-policy/surface.json --governed` |
| TC-4 | AC-3 | The six spoofing variants all assert the SAME absolute string, never a reflected host. | manual read of the diff |

## READING LIST

- `packages/web/e2e/sprint-06/token-matrix-live.spec.ts:240,387` — the exact test title lines; only line 240's string literal changes.
- `packages/web/e2e/sprint-04/opengraph-metadata.spec.ts` and EDGE-005's local `canonical-origin.spec.ts` — the pattern this task's new live spec mirrors, read-only.
- `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/GATE06-AMENDMENT.md` — decision D1.

## DESIGN

**Pattern.** Adopt-then-add: two ACs adopt already-green code as locked flows (metadata only); one AC adds the single small spec this sprint genuinely never wrote (live canonical invariance).

**Anti-pattern.** Widening EDGE-008's own scope retroactively to claim canonical invariance — that was never EDGE-008's contract; a new, narrowly-scoped spec is more honest than stretching an existing one's assertions after the fact.

## AGENT INSTRUCTIONS (TDD flow per AC)

AC-1: RED is the id-collision itself (`grep -c "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone" packages/web/e2e/sprint-06/token-matrix-live.spec.ts` prints `0` before this task). Make the one-line rename, confirm the local flow's OWN id-collision test (`token-path-outcomes.spec.ts`) is untouched and still green. AC-3: write the failing spec first (six requests against a real token, asserting the canonical string), capture RED under `.tmp/sprint-06-.../e2e-evidence/`, then confirm GREEN against the real zone.

## VERIFICATION GATES

- Each AC's VERIFY command exits 0.
- `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures --step 23 --expect green` (repeat for 24, 26) reports `PASS`.

## REVIEW CRITERIA

- Confirm the rename touched exactly one string literal and no assertions.
- Confirm `canonical-origin-live.spec.ts` never falls back to a local URL.
- Confirm the token used is read from the real zone baseline artifact, never hand-typed or seeded locally.

## DEPENDENCIES

- **Depends on:** EDGE-005 (local canonical pattern), EDGE-006 (zone baseline), EDGE-007 (cutover), EDGE-008 (token-matrix-live.spec.ts)
- **Blocks:** the sprint's human testing gate reporting a HONEST pass for steps 23, 24, 26

## NOTES

- `unit_test_justified` is not applicable — every AC drives the real live zone.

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
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN token-matrix-live.spec.ts's two-outcome test currently shares its title with the already-locked local flow WHEN it is renamed to its own SCENARIO-recorded id THEN it can be locked as its OWN flow, proving gate step 26 against the real production hostname.",
      "flow_ref": "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone",
      "test_file": "packages/web/e2e/sprint-06/token-matrix-live.spec.ts",
      "test_function": "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep \"EDGE-008/the-two-outcome-contract-holds-on-the-live-zone\"",
      "test_tier": "integration",
      "verification_service": "the real deployed Worker on the live docs.holocrnlib.com hostname, post-cutover",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "unit_test_justified": null,
      "scenario": {"id": "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone", "primary": true, "test_tier": "integration"},
      "maps_to_ac": null
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the reachable-surface holdout already passes WHEN it is bound as a locked flow THEN gate steps 24 and 26 are backed by a real, replayable, live-zone security check with zero code change.",
      "flow_ref": "EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception",
      "test_file": "packages/web/e2e/sprint-06/token-matrix-live.spec.ts",
      "test_function": "EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep \"EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception\"",
      "test_tier": "integration",
      "verification_service": "the real deployed Worker on the live zone + Cloudflare's own zone-level edge",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "unit_test_justified": null,
      "scenario": {"id": "EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception", "primary": true, "test_tier": "integration"},
      "maps_to_ac": null
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN a real circulating production token WHEN it is requested six spoofed ways against the live hostname THEN every response carrying a canonical element states the SAME absolute string.",
      "flow_ref": "READ06-CANON/canonical-string-is-stable-on-the-live-zone",
      "test_file": "packages/web/e2e/sprint-06/canonical-origin-live.spec.ts",
      "test_function": "READ06-CANON/canonical-string-is-stable-on-the-live-zone",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin-live.spec.ts --project=chromium --grep \"READ06-CANON/canonical-string-is-stable-on-the-live-zone\"",
      "test_tier": "integration",
      "verification_service": "the real deployed Worker on the live docs.holocrnlib.com hostname, post-cutover",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "unit_test_justified": null,
      "scenario": {"id": "READ06-CANON/canonical-string-is-stable-on-the-live-zone", "primary": true, "test_tier": "integration"},
      "maps_to_ac": null
    }
  ]
}
-->
