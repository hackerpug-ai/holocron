# TASK: FIX-GATE06-4 — Live-zone two-outcome, security-holdout, and canonical-invariance locked flows

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** cloudflare-workers-implementer · **Type:** FEATURE · **Points:** 3 · **Wave:** G
> **Status:** ✅ Completed
> **Commit:** `b3fcbbeed12a6cbb740370a1d0e357c6464b8bc4` (reviewer `cloudflare-workers-reviewer` APPROVED cycle 1; merged as `e9b383f0d`)
> **Priority:** P0 · **Assignee:** cloudflare-workers-implementer · **Proposed by:** GATE06-AMEND
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes
> **Supersedes:** `packages/web/e2e/sprint-06/token-matrix-live.spec.ts`

## What this does (cycle 4 — fixes the independent reviewer's NEEDS_FIXES on 62f3f9a)

See `cycle-3.verdict.json` (sprint dir) and `GATE06-AMENDMENT.md`'s R1 section. Cycle 3 already: (1)
added the TC-ZERO grep this task omitted entirely; (2) allowed a THIRD change to
`token-matrix-live.spec.ts` — the security-holdout test's raw-socket host was hardcoded, so an earlier
env override changed zero requests there; (3) tightened READ06-CANON's AC-3 so a 404-everywhere response
(no canonical element anywhere) cannot pass as "stable"; (4) dropped the dependency on FIX-GATE06-3
entirely — this task's canonical spec pins a real token constant instead of reading another task's
artifact, so both tasks run in the SAME parallel wave G SPRINT.md already declares.

**Cycle 4 fixes two things the reviewer still found:** the TC-ZERO row (:118, below) pasted a literal
placeholder string (`<pattern>`) rather than the real committed pattern — run as written, it printed
`0` on EVERY file including known-mutating ones, passing vacuously. It now references the ONE pattern
file FIX-GATE06-3 commits, exactly the way that task's own CRITICAL CONSTRAINTS invoke it. Also: the
CRITICAL CONSTRAINTS' claimed line number for `LIVE_ORIGIN` was off by one (51 vs the real 52).

## How to verify

- **AC-1:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone"` — exit 0
- **AC-2:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception"` — exit 0
- **AC-3:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin-live.spec.ts --project=chromium --grep "READ06-CANON/canonical-string-is-stable-on-the-live-zone"` — exit 0
- **TC-ZERO:** `grep -icEf .spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/tools/tc-zero.ere <file>` (the SAME committed pattern file FIX-GATE06-3 uses,
  at `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/tools/tc-zero.ere`)
  returns `0` on both `token-matrix-live.spec.ts` and `canonical-origin-live.spec.ts`. Verified this
  cycle: `0` on both.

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

- The exact three-line diff for `token-matrix-live.spec.ts`, and nothing else (line numbers verified
  against the file as it stands today — re-check them before editing if the file has moved):
  - Line 52 before: `const LIVE_ORIGIN = "https://docs.holocrnlib.com";`
    Line 52 after: `const LIVE_ORIGIN = process.env.GATE06_LIVE_ORIGIN?.trim() || "https://docs.holocrnlib.com";`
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

- **AC-3's discriminating assertion (R2 fix 4, href pinned literally cycle 5, recommended):** first
  assert that the UNSPOOFED request (`GET /d/<LIVE_TOKEN>`, no header/query/fragment/case
  manipulation) carries EXACTLY ONE `<link rel="canonical">` element whose `href` EQUALS the literal
  string `https://docs.holocrnlib.com/d/${LIVE_TOKEN}` — a hardcoded literal, NEVER
  `` `${LIVE_ORIGIN}/d/${LIVE_TOKEN}` ``. Pinning to `LIVE_ORIGIN` would let a non-default
  `GATE06_LIVE_ORIGIN` override make a reflected/mirrored host look canonically "correct" against
  itself; the whole point of this AC is that the canonical element states the ONE real public origin
  regardless of which host answered the request. Only THEN compare the five spoofed variants against
  that same literal string. A response with ZERO canonical elements anywhere (e.g. every request
  404ing against a wrong `GATE06_LIVE_ORIGIN`) MUST FAIL this first assertion — it may never silently
  satisfy "every response carrying a canonical element states the same string" by vacuously carrying
  none.

- NEVER edit a committed file to fake a RED. NEVER open a WAF exception or touch zone-level Cloudflare configuration.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — PRIMARY (GIVEN/WHEN/THEN and RED-capture TC added cycle 5, recommended)

GIVEN the four REACHABLE live-zone matrix cases (`LIVE_TOKEN` valid-public, `NEVER_MINTED_TOKEN`,
and the two other reachable rows `REACHABLE_MATRIX` defines, out of the scenario's six total —
**reworded cycle 6, R5 non-blocking: "the fifth" implied only five rows total**; the scenario's
valid-revoked row is NOT reachable in production and is explicitly out of scope here — READ06-002's
local `token-path-outcomes.spec.ts` owns that row) WHEN each is fetched over `liveGet`/
`directNeverMintedGet` against `LIVE_ORIGIN` THEN each response classifies as EXACTLY ONE of two
outcomes — `document` (`status === 200` AND the body contains `BASELINE_TITLE`) or `withdrawn` (the
body matches `WITHDRAWN_COPY_PATTERN`) — never `neither`, and the classification for each case
matches that case's `expectedOutcome`.

- **FLOW_REF:** `EDGE-008/the-two-outcome-contract-holds-on-the-live-zone` · **TEST_TIER:** `integration`
- **TEST_FILE:** `packages/web/e2e/sprint-06/token-matrix-live.spec.ts`
- **VERIFICATION_SERVICE:** the real deployed Worker on the live `docs.holocrnlib.com` hostname, post-cutover
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone"`
- **RED:** export `GATE06_LIVE_ORIGIN=https://holocron-web.justin-d51.workers.dev` (the real,
  permanently-404 preview address, per the cutover). Every reachable case now classifies `neither`
  (a `404` body carrying neither `BASELINE_TITLE` nor the withdrawn-copy pattern), so each case's
  `observedOutcome` diverges from its `expectedOutcome` — a real, discriminating failure, not a
  preflight halt.
- **GOVERNED CHECK / RUN_FLOW GATE:** same pattern, gate steps 24, 26.

### AC-2 (GIVEN/WHEN/THEN restated in full cycle 5, recommended)

GIVEN the reachable-surface security holdout's five hostile paths plus the never-minted token
(`HOSTILE_PATHS`, all requested byte-verbatim over `rawGetLive`'s raw TLS socket so no URL parser
normalizes `/../` before the request leaves the process) WHEN each is requested against
`LIVE_ORIGIN` THEN every one answers `200`, `404`, or `308` with a `text/html`-prefixed content
type, a non-empty body, never `500`, never a `/sign-in` redirect, and never `application/json` — and
SEPARATELY, the named exception literal `ZONE_EDGE_BLOCKED_SHAPE` (`/d/..%2f..%2fetc`) is asserted to
answer Cloudflare's own zone-edge `400` before any Worker runs, with no `x-holocron-cache` header
(proving no Worker ever executed) and Cloudflare's own error-page signature.

**RED fixed (R2 fix 3):** export `GATE06_LIVE_ORIGIN=https://origin-docs.holocrnlib.com` — now that
`rawGetLive`'s host is derived from `LIVE_ORIGIN`, every hostile-path request actually goes to the
Access-gated origin, which returns 403/`cf-access-domain` — failing the expected 200/404/308
text/html shapes for a real, discriminating reason.

- **FLOW_REF:** `EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception` · **TEST_TIER:** `integration`
- **TEST_FILE:** `packages/web/e2e/sprint-06/token-matrix-live.spec.ts`
- **VERIFICATION_SERVICE:** the real deployed Worker on the live zone plus Cloudflare's own zone-level edge
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception"`
- **GOVERNED CHECK / RUN_FLOW GATE:** same pattern, gate steps 24, 26.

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
| TC-ZERO | AC-1..AC-3 | The committed `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/tools/tc-zero.ere` pattern returns `0` on both files. | `grep -icEf .spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/tools/tc-zero.ere packages/web/e2e/sprint-06/token-matrix-live.spec.ts; grep -icEf .spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/tools/tc-zero.ere packages/web/e2e/sprint-06/canonical-origin-live.spec.ts` |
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

## Handoff

```json
{
  "task": "FIX-GATE06-4",
  "commit_sha": "b3fcbbeed12a6cbb740370a1d0e357c6464b8bc4",
  "done": "Landed in the FIX-GATE06-4 worktree at b3fcbbeed (merged to main as e9b383f0d, APPROVED cycle 1): token-matrix-live.spec.ts took exactly the three sanctioned changes with zero assertion edits (title rename at packages/web/e2e/sprint-06/token-matrix-live.spec.ts:241, GATE06_LIVE_ORIGIN env override at :52-53, rawGetLive host derivation at :109), canonical-origin-live.spec.ts is NEW (unspoofed exactly-one-canonical assertion FIRST with href pinned to the hardcoded literal https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328, five live-verified spoofed variants, withdrawn-surface zero-canonical check), the EDGE-008 task file gained an Amendments section, and every gate is green against the real zone: three REDs captured via run_flow --expect red on the D5 exports (neither-classification on the workers.dev preview, 403-on-403-origin for the holdout, canonical-count 0 received for READ06-CANON), 3/3 flows PASS via run_flow --expect green, TC-ZERO 0 on both files, governed surface+coldboot exit 0, web+root typecheck and biome clean.",
  "deviations": [
    "The mandated single-line LIVE_ORIGIN after-text is 93 characters and biome's 80-column formatter (a non-bypassable pre-commit gate) wraps it into a two-line const at token-matrix-live.spec.ts:52-53 — expression semantically identical, recorded in the EDGE-008 Amendments note.",
    "canonical-origin-live.spec.ts carries one observation beyond the six-way sweep — the withdrawn /d/share-e2e-neverminted page must carry ZERO canonical elements — added because TC-3's governed surface check can only pass an api_client spec that contains a literal request.get on a /d/share-e2e- path; verified live (404 text/html, zero canonical)."
  ],
  "concerns": [
    "Live 200 document bodies contain words matching WITHDRAWN_COPY_PATTERN (/withdrawn|no longer/i hits document prose — visible as withdrawnCopy:true on the 200 variants in .tmp/READ06-CANON/canonical-origin-live.json); harmless in this spec, but any future test classifying live outcomes on the regex alone, without the status guard token-matrix-live.spec.ts:258-263 uses, could misclassify.",
    "The workers.dev preview origin's 404 content-type varied between probes (text/plain via curl, text/html via the Playwright request fixture); the documented RED discriminators (neither-classification, canonical-count 0) hold either way, but nothing should assert that origin's content-type specifically.",
    "EDGE-008's own task file predates the rename: its REQUIREMENT-CONTRACT TEST_FUNCTION and the TC-1/TC-4 verify commands still grep the old UC-READ-06 title, so those commands match zero tests in this file as written (my Amendments section documents why; the flow itself is safe because READ06-002's local spec still owns that title)."
  ],
  "findings": [
    "A case-bent token (uppercased mcp-fbdeabce-…) resolves withdrawn — 404 text/html with ZERO canonical elements, never canonicalizing back to the original (asserted in canonical-origin-live.spec.ts's case-bent step).",
    "A trailing slash answers 308 with location /d/<token> and zero canonical elements on the 308 itself (asserted in canonical-origin-live.spec.ts's trailing-slash step).",
    "A spoofed Host header is answered 403 by Cloudflare's edge before any Worker runs (probed live with curl; deliberately not asserted in the spec because the request fixture cannot be relied on for Host overrides).",
    "The permanently-404 preview host holocron-web.justin-d51.workers.dev answers every /d/ path class 404 with 'error code: 1042' and zero canonical elements, which is what makes the AC-1/AC-3 RED exports real absence-failures."
  ],
  "scope_impact": [
    {
      "target": "EDGE-008",
      "found": "The task file's REQUIREMENT-CONTRACT TEST_FUNCTION field and its TC-1/TC-4 verify commands (EDGE-008-live-zone-token-matrix-contract-sweep-post-cutover-plus-the.md:194,197, plus the contract's test_function for AC-1) still reference UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third, a title FIX-GATE06-4 renamed off this file.",
      "change": "Re-point those fields at EDGE-008/the-two-outcome-contract-holds-on-the-live-zone (or mark them superseded-by FIX-GATE06-4), so re-running EDGE-008's own verify commands as written does not silently match zero tests."
    }
  ],
  "feedback": []
}
```
