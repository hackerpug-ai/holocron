# TASK: SHELL07-012 — Operator-shell e2e governance: operator-surface.json + operator-coldboot.json policy files, validated against both flow specs

> Status: ✅ Completed

Commit: 9dbdfb4e80836bb375d665d2b8859d3e35a3acc2
> **Sprint:** [sprint-07-the-operator-signs-in-once-and-reaches-his-own-library](./SPRINT.md)
> **Agent:** planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> **Type:** CONFIG · **Points:** 2 · **Wave:** E · **Priority:** P1
> **Status:** Backlog
> **Proposed by:** nextjs-planner
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no

**RUNTIME_COMMANDS:** test: n/a · typecheck: n/a · lint: n/a — a CONFIG task whose verification is the governed checker invocations carried per-AC as `EVIDENCE_COMMAND` (below) and chained in VERIFICATION GATES.

## What this does

The governed e2e policies cover only the public reader: `surface.json`'s `require_any` matches `/d/share-e2e-` navigations and its `require_product_target_any` matches public-reader tokens, so a `/sign-in` → `/library` spec fails `PRODUCT_TARGET_MISSING` today (shared-context.md §3g; the file's own `$comment` names it). This task FINALIZES the pre-landed `.spec/e2e-policy/operator-shell-surface.json` — written at promotion from the planner-validated draft, every checker outcome in its `$comment` verified against the real binaries — and proves it: the task runs the governed checkers against BOTH locked flow specs (the new policy and the REUSED `coldboot.json` on `operator-sign-in.spec.ts`; the UNTOUCHED `surface.json` on `auth-gate.spec.ts`), finalizes the testid strings against what the landed specs actually use, and proves the policy bites by rejecting a throwaway bad probe. The ONE observable: gate step 4 prints `0`.

## Why

A policy that fails its own specs is worse than none, and an ungoverned locked flow is a rubber stamp. The operator-shell policy must prove the spec drives the real operator surface (`page.goto` to `/sign-in` and `/library`), observe PRODUCT-owned targets — `[data-testid="sign-in-form"]` (SHELL07-007) and `[data-testid="library-row"]` (SHELL07-010), never generic roots — and forbid manufacturing the very state the flow exists to prove: `INSERT INTO user/session/account` and `addCookies` are banned so no spec can mint an operator or session row; the sign-in cookie arrives only via the real form, with `storageState` legal only in the empty form. Policies are planning content (like `run_cmd`), so the file is pre-landed and this task's RED is the OLD-policy `PRODUCT_TARGET_MISSING` failure — not file absence.

## How to verify

- **AC-1:** `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed; echo $?` — prints `[e2e_surface_check] surface_ok=true (1 file(s) scanned)` then `0`; the identical run under the OLD `surface.json` exits `1` with `PRODUCT_TARGET_MISSING` (the RED).
- **AC-2:** `python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --policy .spec/e2e-policy/coldboot.json --governed; echo $?` — prints `[coldboot_check] coldboot_ok=true (1 file(s) scanned)` then `0`.
- **AC-3:** `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-07/auth-gate.spec.ts --policy .spec/e2e-policy/surface.json --governed; echo $?` — prints `[e2e_surface_check] surface_ok=true (1 file(s) scanned)` then `0`.
- **AC-4:** the /tmp negative probe (mktemp, never committed) — `exit=1` and four distinct reason lines: `BELOW_SURFACE_ACCESS`, `GENERIC_ROOT_ORACLE`, `SURFACE_DRIVER_MISSING`, `PRODUCT_TARGET_MISSING`.
- **Gate:** the chained gate-step-4 command (VERIFICATION GATES) ends with `0`.

## Scope

**WRITE-ALLOWED:**

- `.spec/e2e-policy/operator-shell-surface.json` (MODIFY — finalization of the pre-landed planner-validated policy: adjust `require_product_target_any` only if the landed specs' selectors differ from `[data-testid="sign-in-form"]` / `[data-testid="library-row"]`; never widen to generic roots)

**WRITE-PROHIBITED:**

- `packages/web/e2e/**` — both flow specs are SHELL07-007's and SHELL07-004's deliverables; a checker failure caused by the SPEC routes back to those tasks, never a spec edit from here
- `.spec/e2e-policy/surface.json` and `.spec/e2e-policy/coldboot.json` — reused read-only per the promotion ruling
- `~/Projects/brain/tools/e2e-surface/**` — the governance contract is fixed
- Any path not explicitly listed in WRITE-ALLOWED

## CRITICAL CONSTRAINTS (Never tier)

- NEVER write any file except .spec/e2e-policy/operator-shell-surface.json — the two flow specs belong to SHELL07-007 and SHELL07-004, and surface.json / coldboot.json are REUSED read-only per the promotion ruling
- NEVER author an operator-coldboot.json or extend surface.json — the merge narrowed this task to the one new surface-policy file (2-1 ruling: per-surface policy files are the established pattern, fulcrum-* precedent)
- NEVER name a generic root (body/html/main/document/*) or a bare selector-API token as a product target — governed mode's vacuity probes reject them, and the two concrete testid selectors are the contract
- NEVER leave a mint-an-operator hole: banned_patterns must include INSERT INTO user/session/account alongside the standing family, with no addCookies carve-out
- NEVER report done on 'the file exists' — the ONE observable is gate step 4's chained governed-check run printing `0`, which requires all three invocations to pass against the real landed specs

**Boundary contracts:**

- require_any proves the spec drives the real operator surface: page.goto to /sign-in and /library, written as `${base}/sign-in` template form or a relative `/sign-in` path — NEVER an inline absolute `http://…` literal: the checker's comment-stripper truncates a line at the first `//`, so an inlined absolute URL makes the driver regex unmatchable and the check fails SURFACE_DRIVER_MISSING (verified live against the real checker at planning time)
- require_product_target_any names only concrete product-owned targets: [data-testid="sign-in-form"] (SHELL07-007) and [data-testid="library-row"] (SHELL07-010) — never body/html/main/document or bare selector-API tokens (governed mode rejects those as vacuous)
- banned_patterns carry the standing family (page.route/context.route, addInitScript, addCookies, localStorage.setItem, the storageState path form AND the non-empty cookie-array form, E2E_BASE_URL literals, INSERT INTO documents/citations/document_assets, test.skip/fixme/fail) plus INSERT INTO user/session/account — a spec may never mint an operator or session row
- the sign-in cookie arrives only via the real form: no addCookies carve-out, storageState only in the empty legal form (the same two-pattern carve-out surface.json uses)
- the product-target selectors must appear in EXECUTABLE observation code within the checker's observation window (~6 lines forward of an expect/assert marker) — the repo's inline house style `await expect(page.locator('[data-testid=...]'))` (public-reader-first-screen.spec.ts:139) satisfies it; a selector hoisted far above its expect does not

## SPECIFICATION

**Objective.** An operator-shell surface policy that genuinely governs the sign-in flow spec, proven against both locked flow specs by the governed checkers, with its bite demonstrated.

**Success state.** Gate step 4's chained governed-check run prints `0`: the new policy passes `operator-sign-in.spec.ts`, the reused `coldboot.json` passes the same spec, the untouched `surface.json` still passes `auth-gate.spec.ts`, and a deliberately bad probe is rejected with four named reasons.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — the new operator policy governs the sign-in flow spec — PRIMARY

GIVEN the landed operator-sign-in.spec.ts (SHELL07-007's data-testid="sign-in-form"; SHELL07-010's data-testid="library-row" rows) and the PRE-LANDED .spec/e2e-policy/operator-shell-surface.json (planner-validated at promotion) WHEN e2e_surface_check.py runs --governed against the spec with that policy THEN it exits 0 printing surface_ok=true: require_any matched a real /sign-in or /library page.goto driver and require_product_target_any matched a concrete testid selector in executable observation code — the identical invocation under the OLD surface.json exits 1 PRODUCT_TARGET_MISSING, and that OLD-policy failure (not file-absence) is the RED.

- **TDD_STATE:** n/a (tdd_mode skipped)
- **FLOW_REF:** `null`
- **TEST_FILE:** `null` (CONFIG task — no test file of its own; see AGENT INSTRUCTIONS)
- **TEST_FUNCTION:** `null`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** `the real e2e_surface_check.py --governed parsing the real landed packages/web/e2e/sprint-07/operator-sign-in.spec.ts and the authored policy on the real filesystem`
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec — the task governs the policies)`
- **EVIDENCE_COMMAND:** `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed; echo $?`
- **EVIDENCE_EXPECTED:** `[e2e_surface_check] surface_ok=true (1 file(s) scanned)` then `0`
- **GATE STEPS:** 4

**SCENARIO**

```json
{
  "id": "SHELL07-012/the-new-operator-policy-governs-the-sign-in-flow-spec",
  "primary": true,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "the real governed checker parsing the real landed operator-sign-in.spec.ts and the new policy file on the real filesystem — no fixture spec, no shortened command",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the policy file is absent or invalid JSON, so the governed check exits 2 with INPUT_INVALID and there is no operator governance at all",
      "the policy is vacuous — require_product_target_any empty or a universal regex that matches bare `locator` text — and governed mode rejects it with SURFACE_POLICY_VACUOUS instead of rubber-stamping the spec",
      "the product targets are generic roots (body/html/main/document) or bare selector-API tokens, so any stub spec satisfies them and the standing PRODUCT_TARGET_MISSING failure mode survives disguised",
      "the landed spec stopped driving /sign-in or /library (no page.goto to either), so require_any never matches and the checker reports SURFACE_DRIVER_MISSING"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "operator-shell-governance-stack",
      "action": {
        "actor": "cli_user",
        "steps": [
          "From the repo root, run `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed`",
          "Capture the checker's real stdout/stderr to .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/shell07-012-governed-checkers.log"
        ]
      },
      "end_state": {
        "must_observe": [
          "exit code `0`",
          "the stdout line `[e2e_surface_check] surface_ok=true (1 file(s) scanned)`"
        ],
        "must_not_observe": [
          "exit code `1`",
          "any of `PRODUCT_TARGET_MISSING`, `SURFACE_DRIVER_MISSING`, `SURFACE_POLICY_VACUOUS`, `BELOW_SURFACE_ACCESS` in the reasons — 0 violations"
        ]
      }
    },
    {
      "start_ref": "operator-shell-governance-stack",
      "action": {
        "actor": "cli_user",
        "steps": [
          "The policy file is PRE-LANDED at .spec/e2e-policy/operator-shell-surface.json from the planner-validated draft (the orchestrator wrote the final bytes at promotion) — file-absence is NOT the RED state. The RED is the OLD-policy failure: run the checker with the only policy that existed before this sprint: `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --policy .spec/e2e-policy/surface.json --governed`",
          "Capture to .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/shell07-012-red.log"
        ]
      },
      "end_state": {
        "must_observe": [
          "exit code `1` with `PRODUCT_TARGET_MISSING` in the reasons — the public-reader policy cannot govern a /sign-in -> /library spec (shared-context.md section 3g); this OLD-policy failure is the RED, the pre-landed file makes file-absence a non-state"
        ],
        "must_not_observe": [
          "exit code `0` — the public-reader policy already governing the operator surface before this sprint's proof"
        ]
      }
    }
  ]
}
```

### AC-2 — the reused coldboot policy holds on the real-form sign-in spec

GIVEN the promotion ruling reuses coldboot.json as-is (no operator-coldboot.json — dropped at merge) WHEN coldboot_check.py runs --governed against operator-sign-in.spec.ts with .spec/e2e-policy/coldboot.json THEN it exits 0 printing coldboot_ok=true: the standing cold-boot family plus the checker's built-in guards hold on a spec that signs in through the real form from a 0-cookie context, with storageState appearing only in the empty legal form if at all.

- **TDD_STATE:** n/a (tdd_mode skipped)
- **FLOW_REF:** `null`
- **TEST_FILE:** `null` (CONFIG task — no test file of its own; see AGENT INSTRUCTIONS)
- **TEST_FUNCTION:** `null`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** `the real coldboot_check.py --governed (policy unioned with its built-in guards) parsing the real landed 0-cookie sign-in spec`
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec — the task governs the policies)`
- **EVIDENCE_COMMAND:** `python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --policy .spec/e2e-policy/coldboot.json --governed; echo $?`
- **EVIDENCE_EXPECTED:** `[coldboot_check] coldboot_ok=true (1 file(s) scanned)` then `0`
- **GATE STEPS:** 4

**SCENARIO**

```json
{
  "id": "SHELL07-012/the-reused-coldboot-policy-holds-on-the-real-form-sign-in-spec",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "the real coldboot checker (policy union with its built-in guards) parsing the real landed 0-cookie sign-in spec",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the spec stubs sign-in by injecting cookies (addCookies) instead of driving the real form — the reused coldboot.json bans it and the check exits 1",
      "the spec carries a storageState path or a non-empty cookie array, so the manufactured state a real 0-cookie stranger never has is detected instead of silently passing",
      "an operator-coldboot.json is demanded instead of the reused file and the checker exits 2 with `bad policy`, exposing the drift the promotion ruling closed"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "operator-shell-governance-stack",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Run `python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --policy .spec/e2e-policy/coldboot.json --governed`",
          "Capture to .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/shell07-012-governed-checkers.log"
        ]
      },
      "end_state": {
        "must_observe": [
          "exit code `0`",
          "the stdout line `[coldboot_check] coldboot_ok=true (1 file(s) scanned)`"
        ],
        "must_not_observe": [
          "exit code `1`",
          "any `forbidden seed matched` line — no manufactured state in the spec"
        ]
      }
    }
  ]
}
```

### AC-3 — flow 2's governance is unchanged

GIVEN the new operator policy is a separate file (the 2-1 ruling over extending surface.json) WHEN e2e_surface_check.py runs --governed against auth-gate.spec.ts with the UNTOUCHED .spec/e2e-policy/surface.json THEN it exits 0 printing surface_ok=true — flow 2's public-reader targets still govern its spec and the operator-surface addition disturbed nothing.

- **TDD_STATE:** n/a (tdd_mode skipped)
- **FLOW_REF:** `null`
- **TEST_FILE:** `null` (CONFIG task — no test file of its own; see AGENT INSTRUCTIONS)
- **TEST_FUNCTION:** `null`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** `the real e2e_surface_check.py --governed parsing the real landed auth-gate.spec.ts against the untouched existing public-reader policy`
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec — the task governs the policies)`
- **EVIDENCE_COMMAND:** `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-07/auth-gate.spec.ts --policy .spec/e2e-policy/surface.json --governed; echo $?`
- **EVIDENCE_EXPECTED:** `[e2e_surface_check] surface_ok=true (1 file(s) scanned)` then `0`
- **GATE STEPS:** 4

**SCENARIO**

```json
{
  "id": "SHELL07-012/flow-2s-public-reader-governance-is-unchanged",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "the real governed checker parsing the real landed auth-gate.spec.ts against the untouched existing public-reader policy",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "this task had extended or rewritten the shared surface.json instead of authoring a separate operator policy (the ruled-out option), so flow 2's public-reader targets are deleted or diluted from the one file that governs auth-gate.spec.ts",
      "auth-gate.spec.ts regressed below its own policy (route interception or a generic-root oracle reappearing), and the regression is hidden because nobody re-ran the existing policy against the spec"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "operator-shell-governance-stack",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Run `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-07/auth-gate.spec.ts --policy .spec/e2e-policy/surface.json --governed`",
          "Capture to .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/shell07-012-governed-checkers.log"
        ]
      },
      "end_state": {
        "must_observe": [
          "exit code `0`",
          "the stdout line `[e2e_surface_check] surface_ok=true (1 file(s) scanned)`"
        ],
        "must_not_observe": [
          "exit code `1`",
          "any of `PRODUCT_TARGET_MISSING`, `SURFACE_DRIVER_MISSING`, `BELOW_SURFACE_ACCESS` in the reasons — 0 violations on the untouched public-reader policy"
        ]
      }
    }
  ]
}
```

### AC-4 — the policy bites — a bad probe is rejected

GIVEN the authored policy WHEN the checker runs --governed against a throwaway /tmp probe spec (no operator route, body-root oracle, addCookies forging a session cookie — created with mktemp, deleted after, never committed) THEN it exits 1 naming BELOW_SURFACE_ACCESS, SURFACE_DRIVER_MISSING, PRODUCT_TARGET_MISSING and GENERIC_ROOT_ORACLE — a policy that rejects nothing is worse than none.

- **TDD_STATE:** n/a (tdd_mode skipped)
- **FLOW_REF:** `null`
- **TEST_FILE:** `null` (CONFIG task — no test file of its own; see AGENT INSTRUCTIONS)
- **TEST_FUNCTION:** `null`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** `the real governed checker rejecting a real on-disk probe file through the committed policy's own rules`
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec — the task governs the policies)`
- **EVIDENCE_COMMAND:** `probe="$(mktemp -t s07012probe).spec.ts"; printf '%s\n' "import { test, expect } from '@playwright/test';" "test('governance probe', async ({ page }) => {" "  await page.goto('https://probe.invalid/dashboard');" "  await expect(page.locator('body')).toBeVisible();" "  await page.context().addCookies([{ name: 'better-auth.session_token', value: 'forged', url: 'https://probe.invalid' }]);" "});" > "$probe"; python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test "$probe" --policy .spec/e2e-policy/operator-shell-surface.json --governed > .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/shell07-012-negative-probe.log 2>&1; echo "exit=$?"; rm -f "$probe"; grep -E "BELOW_SURFACE_ACCESS|GENERIC_ROOT_ORACLE|SURFACE_DRIVER_MISSING|PRODUCT_TARGET_MISSING" .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/shell07-012-negative-probe.log | sort -u`
- **EVIDENCE_EXPECTED:** `exit=1`, then four distinct reason lines: BELOW_SURFACE_ACCESS (the addCookies match), GENERIC_ROOT_ORACLE (the body root), SURFACE_DRIVER_MISSING, PRODUCT_TARGET_MISSING
- **GATE STEPS:** 4 (the bite behind its zero)

**SCENARIO**

```json
{
  "id": "SHELL07-012/the-policy-bites-a-driverless-generic-root-cookie-injecting-probe-is-rejected",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "the real governed checker rejecting a real on-disk probe file through the committed policy's own rules",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the policy is an empty shell that accepts everything — the probe spec exits 0 and the governance is a rubber stamp worse than no policy",
      "the banned family lost its addCookies entry, so the BELOW_SURFACE_ACCESS half of the bite is gone and cookie injection goes ungoverned",
      "the probe is run against a copy of the policy edited for the demo rather than the committed file, staging a bite the real policy does not have"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "operator-shell-governance-stack",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Create a throwaway probe spec under /tmp via mktemp (never inside the repo, never committed): it page.goto's an unrelated /dashboard, asserts on the `body` generic root, and calls page.context().addCookies(...) forging a better-auth.session_token",
          "Run `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test \"$probe\" --policy .spec/e2e-policy/operator-shell-surface.json --governed` against it, capture to .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/shell07-012-negative-probe.log, then delete the probe file"
        ]
      },
      "end_state": {
        "must_observe": [
          "exit code `1`",
          "`BELOW_SURFACE_ACCESS` naming the addCookies match",
          "`SURFACE_DRIVER_MISSING` and `PRODUCT_TARGET_MISSING` (the probe drives no operator route and names no product testid)",
          "`GENERIC_ROOT_ORACLE` naming the body-root selector"
        ],
        "must_not_observe": [
          "exit code `0` — a rubber-stamp policy that rejects nothing",
          "no rejection reasons at all in the captured log"
        ]
      }
    }
  ]
}
```

## TEST CRITERIA

| ID | Maps to | Boolean statement | Evidence command |
|----|---------|-------------------|------------------|
| TC-1 | AC-1 | The policy file carries the full governed shape: all five keys non-empty (allowlist present and empty), a $comment, both concrete testid tokens in require_product_target_any, and the INSERT INTO user/session/account entries in banned_patterns. | `python3 -c 'import json; p=json.load(open(".spec/e2e-policy/operator-shell-surface.json")); t=" ".join(p["require_product_target_any"]); b=" ".join(p["banned_patterns"]); assert p["require_any"] and p["require_product_target_any"] and p["banned_patterns"] and p["banned_success_oracles"] and "$comment" in p and p["allowlist"] == []; assert "sign-in-form" in t and "library-row" in t; assert all(x in b for x in ("user","session","account")); print("POLICY-SHAPE-OK")'` |
| TC-2 | AC-1 | The write boundary holds: this task's diff touches exactly the one new policy file and nothing else — both flow specs and both reused policies are untouched. | `git diff --name-only` |

## READING LIST

- `.spec/e2e-policy/surface.json` 3-39 — PRIMARY PATTERN — the governed policy schema (require_any, require_product_target_any, banned_success_oracles, banned_patterns, allowlist) and the $comment convention recording validation; its own $comment admits PRODUCT_TARGET_MISSING for a /sign-in spec
- `.spec/e2e-policy/coldboot.json` 3-18 — the REUSED cold-boot policy per the ruling: forbidden_seed_patterns the sign-in spec must already satisfy, including the two-pattern storageState carve-out (path form banned, empty legal form allowed)
- `~/Projects/brain/tools/e2e-surface/e2e_surface_check.py` 189-207,322-352 — governed mode's requirements (non-empty, specific driver and product-target rules — vacuity probes) and the observation-window scan: product targets must appear in executable observation code ~6 lines forward of an expect/assert marker
- `~/Projects/brain/tools/e2e-surface/coldboot_check.py` 46-65,108-114 — policy UNION semantics — a project adds product-specific seeds but cannot erase the built-in guards — and governed mode's COLDBOOT_POLICY_VACUOUS rejection
- `packages/web/e2e/public-reader-first-screen.spec.ts` 139 — the repo's inline assertion house style `await expect(page.locator("[data-public-surface]")).toHaveCount(1);` — the pattern the operator specs follow and the product-target regexes must match inside observation windows

## DESIGN

**Pattern.** Per-surface governed policy files (the fulcrum-* precedent; sprint-02 created these files as task deliverables): each locked surface gets its own policy naming its own drivers and product-owned targets, so no policy ever governs a surface it was not written for.

**Anti-pattern.** Extending the shared `surface.json` with operator targets (the ruled-out option) — it muddles two surfaces in one file and couples flow 2's governance to operator-shell edits.

**Interaction notes.** The policy file is pre-landed from the planner-validated draft; the implementer diffs against those bytes and changes only testid strings forced by the landed specs. The frozen SPRINT.md title still names `operator-surface.json` + `operator-coldboot.json` (pre-ruling spellings) — the deliverable is the one `operator-shell-surface.json`; the name drift is RESOLVED at the flow level (surface_policy = `operator-shell-surface.json` pre-landed; coldboot_policy = `coldboot.json` reused).

## AGENT INSTRUCTIONS (TDD flow per AC)

`tdd_mode: skipped` — no RED→GREEN ceremony. The real-services proof is NOT waived: every AC is verified by running the real governed checkers against the real landed spec files, with evidence captured under `.tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/`.

**RED PROOF (pre-state, read-only).** Wave-E RED, captured BEFORE the task's proof run (read-only): `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --policy .spec/e2e-policy/surface.json --governed; echo $?` exits 1 naming PRODUCT_TARGET_MISSING (and SURFACE_DRIVER_MISSING) — the OLD public-reader policy cannot govern the operator spec (shared-context.md section 3g; verified live at planning time). The NEW policy file is PRE-LANDED at .spec/e2e-policy/operator-shell-surface.json from the planner-validated draft (final bytes written by the orchestrator at promotion; every checker outcome in its $comment was verified against the real binaries), so file-absence is NOT the RED — the OLD-policy failure is. Capture the RED run to .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/shell07-012-red.log. tdd_mode is skipped (CONFIG); this pre-state evidence is the negative-control grounding, not a RED->GREEN ceremony.

## VERIFICATION GATES

- **gate_step_4_governed_checkers:** `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed && python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --policy .spec/e2e-policy/coldboot.json --governed && python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-07/auth-gate.spec.ts --policy .spec/e2e-policy/surface.json --governed; echo $?` — the final line prints `0`
- **negative_probe_rejected:** `grep -cE "BELOW_SURFACE_ACCESS|GENERIC_ROOT_ORACLE|SURFACE_DRIVER_MISSING|PRODUCT_TARGET_MISSING" .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/shell07-012-negative-probe.log` — 4 (all four reason codes present)
- **write_boundary:** `git diff --name-only` — exactly .spec/e2e-policy/operator-shell-surface.json

## REVIEW CRITERIA

For nextjs-reviewer:

(1) Re-run all three governed invocations yourself from the repo root and watch them print 0 — do not accept the implementer's captured log alone.
(2) Inspect every regex in the policy against `e2e_surface_check.py`'s specificity rules — a pattern that matches bare `locator`/`getByTestId` text or a generic root is a vacuous policy.
(3) Confirm the negative probe's four reason codes come from the COMMITTED policy, not an edited copy.
(4) Confirm `coldboot.json` and `surface.json` are byte-identical to their pre-task state (git diff clean except the one policy file).
(5) Confirm no carve-out weakens the mint-an-operator ban (`INSERT INTO user/session/account` present, `addCookies` banned unconditionally).
(6) Confirm the landed spec's `page.goto` calls use the `${base}/…` or relative form — an inline absolute URL silently breaks driver matching (the `//` truncation trap in the boundary contracts).
(7) confirm any finalization edit changed ONLY testid/target strings forced by the landed specs (diff the file against the pre-landed planner bytes), and re-ran the three governed invocations plus the negative probe AFTER the finalization edit — a finalized policy re-proved only against the planning draft is unproven.

## DEPENDENCIES

- **Depends on:** SHELL07-007 (the sign-in-form testid and `operator-sign-in.spec.ts`, wave C), SHELL07-010 (the library-row testid, wave D)
- **Blocks:** nothing in-sprint downstream; gate step 4 exercises this task alongside SHELL07-004/SHELL07-007
- **Parallel:** SHELL07-013 (same wave, no shared paths)

## NOTES

- **PRE-LANDED POLICY:** The deliverable changes from NEW to FINALIZE: .spec/e2e-policy/operator-shell-surface.json is pre-landed from the planner-validated draft at promotion. The task (wave E, after SHELL07-007/SHELL07-010) finalizes the testid strings against what the LANDED specs actually use (adjusting require_product_target_any only if the landed selectors differ from [data-testid="sign-in-form"] / [data-testid="library-row"] — never widening to generic roots), then proves AC-1/2/3 by running the governed checkers against both real specs and keeps the AC-4 negative-probe bite. The ONE observable is unchanged: gate step 4 prints 0.
- **WRITE BOUNDARY:** write_allowed stays exactly ['.spec/e2e-policy/operator-shell-surface.json'] — now a MODIFY (finalization) rather than a NEW. surface.json and coldboot.json remain reused read-only; TC-2's git-diff expectation is unchanged.
- **ORCHESTRATOR FLAGS:**
  - VERIFY-NULL RATIONALE (sprint-06 EDGE-006 precedent): this CONFIG task owns no test file and may not create one (the two flow specs belong to SHELL07-007/SHELL07-004). An AC verify naming their spec files would be an unowned-path violation, and chaining the three checker lanes is BROAD_PROOF_COMMAND. The ACs carry verify:null with the exact governed checker invocations in evidence_command/evidence_expected; the chained gate-step-4 command lives in verification_gates.gate_step_4_governed_checkers.
  - FLOW OWNERSHIP: flow_ref is null on every AC by design — both locked flows are owned by SHELL07-007 and SHELL07-004; this task governs the governance (gate step 4 exercises it alongside them). The former POLICY-NAME DRIFT flag is RESOLVED: locked flow's surface_policy = operator-shell-surface.json (pre-landed), coldboot_policy = coldboot.json (reused).

## REQUIREMENT-CONTRACT v1 (machine-readable)

<!-- REQUIREMENT-CONTRACT v1
<!--
{
  "version": "1",
  "task_id": "SHELL07-012",
  "tdd_mode": "skipped",
  "verification_policy": {
    "requires_tests": false,
    "requires_red_evidence": false,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "operator-shell-governance-stack": {
      "description": "Post-wave-D repo state, none of it written by this task: SHELL07-007 (wave C) has landed packages/web/e2e/sprint-07/operator-sign-in.spec.ts, which drives page.goto to /sign-in and /library and signs in through the real form carrying data-testid=\"sign-in-form\"; SHELL07-010 (wave D) has landed every /library row carrying data-testid=\"library-row\"; SHELL07-004 (wave B) has landed packages/web/e2e/sprint-07/auth-gate.spec.ts navigating /d/share-e2e-figures and asserting `Edge Inference Cost Curves`. The existing governed policies .spec/e2e-policy/surface.json and .spec/e2e-policy/coldboot.json are present and untouched, and the checkers e2e_surface_check.py / coldboot_check.py run from ~/Projects/brain/tools/e2e-surface/.",
      "seed_method": "recorded_external",
      "records": [
        "packages/web/e2e/sprint-07/operator-sign-in.spec.ts exists and contains page.goto to /sign-in and to /library",
        "the sign-in form in packages/web/app/(auth) carries data-testid=\"sign-in-form\" (SHELL07-007)",
        "every rendered LibraryRow carries data-testid=\"library-row\" (SHELL07-010)",
        ".spec/e2e-policy/surface.json and .spec/e2e-policy/coldboot.json exist with the shapes verified in shared-context.md section 3g"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the landed operator-sign-in.spec.ts (SHELL07-007's data-testid=\"sign-in-form\"; SHELL07-010's data-testid=\"library-row\" rows) and the PRE-LANDED .spec/e2e-policy/operator-shell-surface.json (planner-validated at promotion) WHEN e2e_surface_check.py runs --governed against the spec with that policy THEN it exits 0 printing surface_ok=true: require_any matched a real /sign-in or /library page.goto driver and require_product_target_any matched a concrete testid selector in executable observation code — the identical invocation under the OLD surface.json exits 1 PRODUCT_TARGET_MISSING, and that OLD-policy failure (not file-absence) is the RED.",
      "maps_to_ac": null,
      "flow_ref": null,
      "test_file": null,
      "test_function": null,
      "verify": null,
      "test_tier": "integration",
      "verification_service": "the real e2e_surface_check.py --governed parsing the real landed packages/web/e2e/sprint-07/operator-sign-in.spec.ts and the authored policy on the real filesystem",
      "surface_policy": null,
      "unit_test_justified": null,
      "evidence_command": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed; echo $?",
      "evidence_expected": "`[e2e_surface_check] surface_ok=true (1 file(s) scanned)` then `0`",
      "scenario": {
        "id": "SHELL07-012/the-new-operator-policy-governs-the-sign-in-flow-spec",
        "primary": true,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "the real governed checker parsing the real landed operator-sign-in.spec.ts and the new policy file on the real filesystem — no fixture spec, no shortened command",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the policy file is absent or invalid JSON, so the governed check exits 2 with INPUT_INVALID and there is no operator governance at all",
            "the policy is vacuous — require_product_target_any empty or a universal regex that matches bare `locator` text — and governed mode rejects it with SURFACE_POLICY_VACUOUS instead of rubber-stamping the spec",
            "the product targets are generic roots (body/html/main/document) or bare selector-API tokens, so any stub spec satisfies them and the standing PRODUCT_TARGET_MISSING failure mode survives disguised",
            "the landed spec stopped driving /sign-in or /library (no page.goto to either), so require_any never matches and the checker reports SURFACE_DRIVER_MISSING"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "operator-shell-governance-stack",
            "action": {
              "actor": "cli_user",
              "steps": [
                "From the repo root, run `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed`",
                "Capture the checker's real stdout/stderr to .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/shell07-012-governed-checkers.log"
              ]
            },
            "end_state": {
              "must_observe": [
                "exit code `0`",
                "the stdout line `[e2e_surface_check] surface_ok=true (1 file(s) scanned)`"
              ],
              "must_not_observe": [
                "exit code `1`",
                "any of `PRODUCT_TARGET_MISSING`, `SURFACE_DRIVER_MISSING`, `SURFACE_POLICY_VACUOUS`, `BELOW_SURFACE_ACCESS` in the reasons — 0 violations"
              ]
            }
          },
          {
            "start_ref": "operator-shell-governance-stack",
            "action": {
              "actor": "cli_user",
              "steps": [
                "The policy file is PRE-LANDED at .spec/e2e-policy/operator-shell-surface.json from the planner-validated draft (the orchestrator wrote the final bytes at promotion) — file-absence is NOT the RED state. The RED is the OLD-policy failure: run the checker with the only policy that existed before this sprint: `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --policy .spec/e2e-policy/surface.json --governed`",
                "Capture to .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/shell07-012-red.log"
              ]
            },
            "end_state": {
              "must_observe": [
                "exit code `1` with `PRODUCT_TARGET_MISSING` in the reasons — the public-reader policy cannot govern a /sign-in -> /library spec (shared-context.md section 3g); this OLD-policy failure is the RED, the pre-landed file makes file-absence a non-state"
              ],
              "must_not_observe": [
                "exit code `0` — the public-reader policy already governing the operator surface before this sprint's proof"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the promotion ruling reuses coldboot.json as-is (no operator-coldboot.json — dropped at merge) WHEN coldboot_check.py runs --governed against operator-sign-in.spec.ts with .spec/e2e-policy/coldboot.json THEN it exits 0 printing coldboot_ok=true: the standing cold-boot family plus the checker's built-in guards hold on a spec that signs in through the real form from a 0-cookie context, with storageState appearing only in the empty legal form if at all.",
      "maps_to_ac": null,
      "flow_ref": null,
      "test_file": null,
      "test_function": null,
      "verify": null,
      "test_tier": "integration",
      "verification_service": "the real coldboot_check.py --governed (policy unioned with its built-in guards) parsing the real landed 0-cookie sign-in spec",
      "surface_policy": null,
      "unit_test_justified": null,
      "evidence_command": "python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --policy .spec/e2e-policy/coldboot.json --governed; echo $?",
      "evidence_expected": "`[coldboot_check] coldboot_ok=true (1 file(s) scanned)` then `0`",
      "scenario": {
        "id": "SHELL07-012/the-reused-coldboot-policy-holds-on-the-real-form-sign-in-spec",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "the real coldboot checker (policy union with its built-in guards) parsing the real landed 0-cookie sign-in spec",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the spec stubs sign-in by injecting cookies (addCookies) instead of driving the real form — the reused coldboot.json bans it and the check exits 1",
            "the spec carries a storageState path or a non-empty cookie array, so the manufactured state a real 0-cookie stranger never has is detected instead of silently passing",
            "an operator-coldboot.json is demanded instead of the reused file and the checker exits 2 with `bad policy`, exposing the drift the promotion ruling closed"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "operator-shell-governance-stack",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Run `python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --policy .spec/e2e-policy/coldboot.json --governed`",
                "Capture to .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/shell07-012-governed-checkers.log"
              ]
            },
            "end_state": {
              "must_observe": [
                "exit code `0`",
                "the stdout line `[coldboot_check] coldboot_ok=true (1 file(s) scanned)`"
              ],
              "must_not_observe": [
                "exit code `1`",
                "any `forbidden seed matched` line — no manufactured state in the spec"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the new operator policy is a separate file (the 2-1 ruling over extending surface.json) WHEN e2e_surface_check.py runs --governed against auth-gate.spec.ts with the UNTOUCHED .spec/e2e-policy/surface.json THEN it exits 0 printing surface_ok=true — flow 2's public-reader targets still govern its spec and the operator-surface addition disturbed nothing.",
      "maps_to_ac": null,
      "flow_ref": null,
      "test_file": null,
      "test_function": null,
      "verify": null,
      "test_tier": "integration",
      "verification_service": "the real e2e_surface_check.py --governed parsing the real landed auth-gate.spec.ts against the untouched existing public-reader policy",
      "surface_policy": null,
      "unit_test_justified": null,
      "evidence_command": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-07/auth-gate.spec.ts --policy .spec/e2e-policy/surface.json --governed; echo $?",
      "evidence_expected": "`[e2e_surface_check] surface_ok=true (1 file(s) scanned)` then `0`",
      "scenario": {
        "id": "SHELL07-012/flow-2s-public-reader-governance-is-unchanged",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "the real governed checker parsing the real landed auth-gate.spec.ts against the untouched existing public-reader policy",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "this task had extended or rewritten the shared surface.json instead of authoring a separate operator policy (the ruled-out option), so flow 2's public-reader targets are deleted or diluted from the one file that governs auth-gate.spec.ts",
            "auth-gate.spec.ts regressed below its own policy (route interception or a generic-root oracle reappearing), and the regression is hidden because nobody re-ran the existing policy against the spec"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "operator-shell-governance-stack",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Run `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-07/auth-gate.spec.ts --policy .spec/e2e-policy/surface.json --governed`",
                "Capture to .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/shell07-012-governed-checkers.log"
              ]
            },
            "end_state": {
              "must_observe": [
                "exit code `0`",
                "the stdout line `[e2e_surface_check] surface_ok=true (1 file(s) scanned)`"
              ],
              "must_not_observe": [
                "exit code `1`",
                "any of `PRODUCT_TARGET_MISSING`, `SURFACE_DRIVER_MISSING`, `BELOW_SURFACE_ACCESS` in the reasons — 0 violations on the untouched public-reader policy"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the authored policy WHEN the checker runs --governed against a throwaway /tmp probe spec (no operator route, body-root oracle, addCookies forging a session cookie — created with mktemp, deleted after, never committed) THEN it exits 1 naming BELOW_SURFACE_ACCESS, SURFACE_DRIVER_MISSING, PRODUCT_TARGET_MISSING and GENERIC_ROOT_ORACLE — a policy that rejects nothing is worse than none.",
      "maps_to_ac": null,
      "flow_ref": null,
      "test_file": null,
      "test_function": null,
      "verify": null,
      "test_tier": "integration",
      "verification_service": "the real governed checker rejecting a real on-disk probe file through the committed policy's own rules",
      "surface_policy": null,
      "unit_test_justified": null,
      "evidence_command": "probe=\"$(mktemp -t s07012probe).spec.ts\"; printf '%s\\n' \"import { test, expect } from '@playwright/test';\" \"test('governance probe', async ({ page }) => {\" \"  await page.goto('https://probe.invalid/dashboard');\" \"  await expect(page.locator('body')).toBeVisible();\" \"  await page.context().addCookies([{ name: 'better-auth.session_token', value: 'forged', url: 'https://probe.invalid' }]);\" \"});\" > \"$probe\"; python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test \"$probe\" --policy .spec/e2e-policy/operator-shell-surface.json --governed > .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/shell07-012-negative-probe.log 2>&1; echo \"exit=$?\"; rm -f \"$probe\"; grep -E \"BELOW_SURFACE_ACCESS|GENERIC_ROOT_ORACLE|SURFACE_DRIVER_MISSING|PRODUCT_TARGET_MISSING\" .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/shell07-012-negative-probe.log | sort -u",
      "evidence_expected": "`exit=1`, then four distinct reason lines: BELOW_SURFACE_ACCESS (the addCookies match), GENERIC_ROOT_ORACLE (the body root), SURFACE_DRIVER_MISSING, PRODUCT_TARGET_MISSING",
      "scenario": {
        "id": "SHELL07-012/the-policy-bites-a-driverless-generic-root-cookie-injecting-probe-is-rejected",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "the real governed checker rejecting a real on-disk probe file through the committed policy's own rules",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the policy is an empty shell that accepts everything — the probe spec exits 0 and the governance is a rubber stamp worse than no policy",
            "the banned family lost its addCookies entry, so the BELOW_SURFACE_ACCESS half of the bite is gone and cookie injection goes ungoverned",
            "the probe is run against a copy of the policy edited for the demo rather than the committed file, staging a bite the real policy does not have"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "operator-shell-governance-stack",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Create a throwaway probe spec under /tmp via mktemp (never inside the repo, never committed): it page.goto's an unrelated /dashboard, asserts on the `body` generic root, and calls page.context().addCookies(...) forging a better-auth.session_token",
                "Run `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test \"$probe\" --policy .spec/e2e-policy/operator-shell-surface.json --governed` against it, capture to .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/shell07-012-negative-probe.log, then delete the probe file"
              ]
            },
            "end_state": {
              "must_observe": [
                "exit code `1`",
                "`BELOW_SURFACE_ACCESS` naming the addCookies match",
                "`SURFACE_DRIVER_MISSING` and `PRODUCT_TARGET_MISSING` (the probe drives no operator route and names no product testid)",
                "`GENERIC_ROOT_ORACLE` naming the body-root selector"
              ],
              "must_not_observe": [
                "exit code `0` — a rubber-stamp policy that rejects nothing",
                "no rejection reasons at all in the captured log"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The policy file carries the full governed shape: all five keys non-empty (allowlist present and empty), a $comment, both concrete testid tokens in require_product_target_any, and the INSERT INTO user/session/account entries in banned_patterns.",
      "maps_to_ac": "AC-1",
      "verify": null,
      "evidence_command": "python3 -c 'import json; p=json.load(open(\".spec/e2e-policy/operator-shell-surface.json\")); t=\" \".join(p[\"require_product_target_any\"]); b=\" \".join(p[\"banned_patterns\"]); assert p[\"require_any\"] and p[\"require_product_target_any\"] and p[\"banned_patterns\"] and p[\"banned_success_oracles\"] and \"$comment\" in p and p[\"allowlist\"] == []; assert \"sign-in-form\" in t and \"library-row\" in t; assert all(x in b for x in (\"user\",\"session\",\"account\")); print(\"POLICY-SHAPE-OK\")'",
      "evidence_expected": "POLICY-SHAPE-OK"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The write boundary holds: this task's diff touches exactly the one new policy file and nothing else — both flow specs and both reused policies are untouched.",
      "maps_to_ac": "AC-1",
      "verify": null,
      "evidence_command": "git diff --name-only",
      "evidence_expected": "exactly `.spec/e2e-policy/operator-shell-surface.json`"
    }
  ]
}
-->

## Handoff

```json
{
  "task": "SHELL07-012",
  "commit_sha": "9dbdfb4e80836bb375d665d2b8859d3e35a3acc2",
  "done": "Landed the finalized .spec/e2e-policy/operator-shell-surface.json (one added require_product_target_any entry, the executable getByTestId(\"library-row\") form at operator-shell-surface.json:7) with real-checker proof: AC-1 exit 0 on operator-sign-in.spec.ts, AC-2 exit 0 with reused coldboot.json, AC-3 exit 0 with untouched surface.json on auth-gate.spec.ts, AC-4 negative probe exit 1 with all four reason codes, TC-1 POLICY-SHAPE-OK, TC-2 diff exactly the one policy file, and the chained gate-step-4 command printing a final 0 — approved at 9dbdfb4e and merged to main as b68ea58c.",
  "deviations": [
    "The scripted RED reason did not occur: the task expected exit 1 naming PRODUCT_TARGET_MISSING under old surface.json, but the run produced SURFACE_DRIVER_MISSING only because the landed spec's library-leg expect message quotes the seeded title inside an observation window (operator-sign-in.spec.ts:454), matching surface.json's 'Edge Inference Cost Curves' target (.spec/e2e-policy/surface.json:16); both files are write-prohibited for this task, so the RED stands as captured and is documented in .tmp/SHELL07-012/cycle-1/RED-NOTE.md."
  ],
  "concerns": [
    "Even after the finalization, the library-row target pattern never independently matches: the spec's only executable usage (operator-sign-in.spec.ts:437) sits ~11 lines above its first expect, outside the checker's 6-line observation window, so operator-policy governance of /library rests entirely on the sign-in-form match under require_product_target_any's ANY semantics — watch any spec restructure that removes the sign-in-form expect.",
    "Expect-message string leakage works in both directions: a quoted product literal inside an expect call satisfies a policy target, so future specs governed by surface.json could pass product-target via prose strings rather than real product selectors — watch surface.json-governed specs accumulating title-quoting messages.",
    "SPRINT.md gate step 4 prose still names the stale operator-surface.json/operator-coldboot.json spellings — confirm the reviewer/review lane actually reconciled that prose, since I could not touch it."
  ],
  "findings": [
    "The checker's positive evidence (drivers, product targets) is matched against comment-stripped source while banned_patterns are matched against the RAW source (e2e_surface_check.py:174-186 vs :374-381), so a spec can safely say 'no addCookies,' in a comment but a comment containing 'addCookies(' with the paren would fail BELOW_SURFACE_ACCESS.",
    "strip_comments collapses a block comment to a single empty line rather than preserving its line count, so post-strip observation windows do not align with original file line numbers (e2e_surface_check.py:177) — window math must be done on stripped indices.",
    "Observation windows are the marker line plus 6 lines forward on stripped source (e2e_surface_check.py:199), and marker matching is case/space-insensitive substring matching including '.toBe' and 'waitFor' (e2e_surface_check.py:40-66), so a getByTestId hoisted more than a few lines above its first expect/assert is invisible to product-target governance.",
    "require_product_target_any is satisfied by ANY one pattern matching any one window, meaning a policy can carry dead entries without failing governed mode — specificity is enforced only at policy-load time against vacuity/generic probes (e2e_surface_check.py:131-141), not against whether the pattern ever matches the governed spec.",
    "Fresh kb-run-sprint worktrees ship without node_modules and the repo's lefthook pre-commit runs repo-typecheck (tsgo), so pnpm install --frozen-lockfile is required before any commit, even for a JSON-only change."
  ],
  "scope_impact": [
    {"target": "SHELL07-007", "found": "The spec's library-leg expect quotes 'Edge Inference Cost Curves' inside the assertion window (operator-sign-in.spec.ts:454), which let the OLD public-reader policy partially satisfy product-target against a /sign-in→/library spec and is why the scripted RED reason changed.", "change": "If the owner wants the old-policy RED to reproduce as scripted, re-anchor the assertion message to not carry the surface.json target literal, or accept the documented drift in RED-NOTE.md as the permanent RED record."},
    {"target": "SHELL07-010", "found": "The spec's executable library-row usage (operator-sign-in.spec.ts:437) is outside every observation window, so the new policy's library-row entries never independently match.", "change": "Optionally restructure the library leg so page.getByTestId(\"library-row\") sits within 6 lines of its first expect, making the second product target genuinely load-bearing instead of comment-only."},
    {"target": "GATE:UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload", "found": "Gate step 4's chained governed-check command passes from the merged state (final line 0) with the real policy files operator-shell-surface.json and reused coldboot.json.", "change": "None to the command itself; only the SPRINT.md prose around it needs the stale policy filenames reconciled (owned by the reviewer lane per TASK-SHELL07-012.md:350)."}
  ],
  "feedback": [
    "Script RED reasons as empirical exit codes with --emit-captured reason sets treated as a recorded baseline, not an exact expectation — planning-time validation of AC-1's RED drifted the moment the landed spec gained a title-quoting expect message, and the implementer had to adjudicate the substitution.",
    "TC-2's 'git diff --name-only shows exactly the one policy file' conflicts with evidence capture under .tmp (which must be force-added and committed); harmonize by stating the tracked-source boundary as 'exactly the one policy file outside .tmp evidence' so future CONFIG tasks do not guess at the commit scope."
  ]
}
```
