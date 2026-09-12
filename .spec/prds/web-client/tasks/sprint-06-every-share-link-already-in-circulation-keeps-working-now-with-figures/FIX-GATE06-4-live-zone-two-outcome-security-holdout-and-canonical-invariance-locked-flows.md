# TASK: FIX-GATE06-4 — Live-zone two-outcome, security-holdout, and canonical-invariance locked flows

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** cloudflare-workers-implementer · **Type:** FEATURE · **Points:** 3 · **Wave:** G
> **Status:** ⬜ Pending
> **Priority:** P0 · **Assignee:** cloudflare-workers-implementer · **Proposed by:** GATE06-AMEND
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes
> **Supersedes:** `packages/web/e2e/sprint-06/token-matrix-live.spec.ts`

## What this does (cycle 3 — fixes the independent reviewer's NEEDS_FIXES on ed7ed8aa)

See `cycle-2.verdict.json` (sprint dir) and `GATE06-AMENDMENT.md`'s "Cycle 2 → Cycle 3" section. This
cycle: (1) adds the TC-ZERO grep gate cycle 2 omitted for this task entirely; (2) allows a THIRD change
to `token-matrix-live.spec.ts` — the security-holdout test's raw-socket host was hardcoded, so cycle 2's
env override changed zero requests there; (3) tightens READ06-CANON's AC-3 so a 404-everywhere response
(no canonical element anywhere) cannot pass as "stable"; (4) drops the dependency on FIX-GATE06-3
entirely — this task's canonical spec now pins a real token constant instead of reading
FIX-GATE06-3 AC-2's artifact, so both tasks run in the SAME parallel wave G SPRINT.md already declares.

## How to verify

- **AC-1:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone"` — exit 0
- **AC-2:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception"` — exit 0
- **AC-3:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin-live.spec.ts --project=chromium --grep "READ06-CANON/canonical-string-is-stable-on-the-live-zone"` — exit 0
- **TC-ZERO:** the identical grep from FIX-GATE06-3's CRITICAL CONSTRAINTS returns `0` on both
  `token-matrix-live.spec.ts` and `canonical-origin-live.spec.ts`.

## Scope

**WRITE-ALLOWED:**

- `packages/web/e2e/sprint-06/token-matrix-live.spec.ts (MODIFY — supersedes; three changes only, zero assertion changes: the title rename, the LIVE_ORIGIN env override, and the rawGetLive host fix — see CRITICAL CONSTRAINTS for the exact before/after of all three)`
- `packages/web/e2e/sprint-06/canonical-origin-live.spec.ts (NEW)`
- `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/EDGE-008-live-zone-token-matrix-contract-sweep-post-cutover-plus-the.md (MODIFY — append an Amendments section recording all three changes)`

**WRITE-PROHIBITED:**

- Any assertion inside `token-matrix-live.spec.ts`.
- `packages/web/e2e/sprint-06/token-path-outcomes.spec.ts`, `packages/web/e2e/sprint-06/circulating-links.spec.ts`, `packages/web/e2e/sprint-04/canonical-origin.spec.ts` — untouched.
- Any file not explicitly listed in WRITE-ALLOWED.

## CRITICAL CONSTRAINTS (Never tier)

- The exact three-line diff for `token-matrix-live.spec.ts`, and nothing else:
  - Line 51 before: `const LIVE_ORIGIN = "https://docs.holocrnlib.com";`
    Line 51 after: `const LIVE_ORIGIN = process.env.GATE06_LIVE_ORIGIN?.trim() || "https://docs.holocrnlib.com";`
  - Line 108 before: `host: "docs.holocrnlib.com",`
    Line 108 after: `host: new URL(LIVE_ORIGIN).host,`
  - Line 240 before: `test("UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third", async ({`
    Line 240 after: `test("EDGE-008/the-two-outcome-contract-holds-on-the-live-zone", async ({`

  (Cycle 2 shipped only the first and third changes; `rawGetLive`'s hardcoded `host` at line 108 meant
  the security-holdout test — which uses `rawGetLive` exclusively for its hostile-path sweep — never
  actually read the env override, so its RED could never fail. This cycle adds the second line.)

- `canonical-origin-live.spec.ts` MUST use the `request` fixture only (api_client) — no `page.goto` —
  and MUST read its base URL via the SAME `GATE06_LIVE_ORIGIN` variable (default
  `https://docs.holocrnlib.com`).

- `canonical-origin-live.spec.ts` MUST pin a real circulating production token as a literal constant
  (the SAME `LIVE_TOKEN`/`BASELINE_TITLE` pattern `token-matrix-live.spec.ts:55,58` already uses,
  reusing the identical values: `mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328`) — NEVER a read of
  `zone-baseline.json` or any file another task's test writes. This removes the FIX-GATE06-3 dependency.

- **AC-3's discriminating assertion (R2 fix 4):** first assert that the UNSPOOFED request
  (`GET /d/<LIVE_TOKEN>`, no header/query/fragment/case manipulation) carries EXACTLY ONE
  `<link rel="canonical">` element whose `href` equals `${LIVE_ORIGIN}/d/${LIVE_TOKEN}`. Only THEN
  compare the five spoofed variants against that same string. A response with ZERO canonical elements
  anywhere (e.g. every request 404ing against a wrong `GATE06_LIVE_ORIGIN`) MUST FAIL this first
  assertion — it may never silently satisfy "every response carrying a canonical element states the
  same string" by vacuously carrying none.

- NEVER edit a committed file to fake a RED. NEVER open a WAF exception or touch zone-level Cloudflare configuration.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — PRIMARY

Unchanged assertions from cycle 2; RED unchanged (`GATE06_LIVE_ORIGIN=https://origin-docs.holocrnlib.com`
— this test uses `liveGet`/`directNeverMintedGet`, both already env-driven, confirmed safe/runnable by
the reviewer).

- **FLOW_REF:** `EDGE-008/the-two-outcome-contract-holds-on-the-live-zone` · **TEST_TIER:** `integration`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone"`
- **GATE STEPS:** 26, 24

### AC-2

**RED fixed (R2 fix 3):** export `GATE06_LIVE_ORIGIN=https://origin-docs.holocrnlib.com` — now that
`rawGetLive`'s host is derived from `LIVE_ORIGIN`, every hostile-path request actually goes to the
Access-gated origin, which returns 403/`cf-access-domain` — failing the expected 200/404/308
text/html shapes for a real, discriminating reason.

- **FLOW_REF:** `EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception` · **TEST_TIER:** `integration`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception"`
- **GATE STEPS:** 24, 26

### AC-3

GIVEN the pinned real circulating token WHEN it is requested six ways (unspoofed, then five spoofed
variants) against the live hostname THEN the unspoofed request carries EXACTLY ONE canonical element
matching the expected string, and every spoofed variant carrying a canonical element states that SAME
string.

- **FLOW_REF:** `READ06-CANON/canonical-string-is-stable-on-the-live-zone` · **TEST_TIER:** `integration`
- **TEST_FILE:** `packages/web/e2e/sprint-06/canonical-origin-live.spec.ts`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin-live.spec.ts --project=chromium --grep "READ06-CANON/canonical-string-is-stable-on-the-live-zone"`
- **GATE STEPS:** 23
- **RED:** export `GATE06_LIVE_ORIGIN=https://holocron-web.justin-d51.workers.dev` (the real,
  permanently-404 preview address). The unspoofed request's own "exactly one canonical element present"
  assertion fails on a real absence (0 elements, not a reflection) — this is now the FIRST assertion
  the test runs, so the RED cannot be satisfied vacuously.

## TEST CRITERIA

| ID | Maps to | Boolean statement | Verify |
|----|---------|-------------------|--------|
| TC-ZERO | AC-1..AC-3 | The FIX-GATE06-3 TC-ZERO grep returns `0` on both files. | `grep -icE '<pattern>' packages/web/e2e/sprint-06/token-matrix-live.spec.ts packages/web/e2e/sprint-06/canonical-origin-live.spec.ts` |
| TC-1 | AC-1,AC-2 | `git diff --stat token-matrix-live.spec.ts` shows exactly the three named line changes. | `git diff --stat` |
| TC-3 | AC-3 | Governed surface/coldboot pass. | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-06/canonical-origin-live.spec.ts --policy .spec/e2e-policy/surface.json --governed` |

## DEPENDENCIES

- **Depends on:** EDGE-005, EDGE-006, EDGE-007, EDGE-008 (all landed)
- **Blocks:** the sprint's human testing gate reporting a HONEST pass for steps 23, 24, 26

## REQUIREMENT-CONTRACT v1 (machine-readable)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FIX-GATE06-4",
  "tdd_mode": "red_first",
  "supersedes": ["packages/web/e2e/sprint-06/token-matrix-live.spec.ts"],
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "requirements": [
    {
      "id": "AC-1", "type": "acceptance_criterion", "primary": true,
      "description": "GIVEN token-matrix-live.spec.ts's two-outcome test WHEN renamed and given an env-driven base URL THEN it is its own locked, RED-capturable flow.",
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
      "description": "GIVEN the reachable-surface holdout WHEN rawGetLive's host is derived from LIVE_ORIGIN THEN its RED is runnable and gate steps 24/26 are backed for real.",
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
      "description": "GIVEN a pinned real circulating token WHEN requested six ways against the live hostname THEN the unspoofed request carries exactly one canonical element, and every spoofed variant carrying one states the same string.",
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
