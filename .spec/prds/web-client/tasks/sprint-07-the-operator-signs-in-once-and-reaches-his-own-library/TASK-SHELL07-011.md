# TASK: SHELL07-011 — Public-cache boundary regression under the expanded operator matcher (CAP-AUTH-02): session-carrying /d/ requests cannot poison or vary the public cache

> **Sprint:** [sprint-07-the-operator-signs-in-once-and-reaches-his-own-library](./SPRINT.md)
> **Agent:** planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> Status: ✅ Completed

Commit: 5edfad8a5ac4c8f5ac6b8a020631f415ec745758
> **Type:** INFRA (corrected at consolidation — SPRINT.md's table cell said FEATURE; see NOTES) · **Points:** 3 · **Wave:** D
> **Status:** Backlog
> **Proposed by:** cloudflare-workers-planner
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## BACKGROUND

SHELL07-004 expands `packages/web/proxy.ts`'s matcher to the operator routes — the first change to proxy.ts since the sprint-05/06 public-cache boundary landed (matcher `proxy.ts:160-172`; identity-free inner fill `253-267`; admission gate `288-304`; 3xx set-cookie strip `336-341`). CAP-AUTH-02's failure mode — a session-aware response entering the pathname-keyed public cache, or the new operator branch capturing a `/d/` path — is invisible to every redirect-focused spec in this sprint. This task is the regression proof: one lane spec, nothing else.

## CRITICAL CONSTRAINTS (Never tier)

- NEVER inject cookies: sign in through the real POST /api/auth/sign-in/email and let Set-Cookie happen. `addCookies(` and any path-or-cookie-bearing storageState are fatal banned patterns (.spec/e2e-policy/surface.json + coldboot.json); the only legal storageState is the empty carve-out `storageState: { cookies: [], origins: [] }`.

- NEVER weaken proxy.ts to make this spec pass — proxy.ts is SHELL07-004's file; this task writes exactly ONE file (the spec). A failing boundary is a finding to report, not an assertion to relax.

- Test titles MUST start with `UC-SHELL-01/…` and MUST NEVER contain `journeys/` — harness pass 1 greps `^(?!.*journeys/)`, so a `journeys/` title is silently excluded from the suite.

- The spec runs against the real managed stack (built Worker 127.0.0.1:8788 + real origin 127.0.0.1:4111) — never a mocked fetch, never page.route/context.route interception, never a local static server.

- The doubly-encoded shape `%2f%2e%2e%2f` is asserted by its LOCAL Worker outcome (200/404/308) — do NOT port EDGE-008's zone-edge `400` expectation here; no Cloudflare WAF fronts 127.0.0.1:8788.

## SPECIFICATION

**Objective.** Prove the public-cache boundary held after the operator matcher landed: byte-identical cached public bytes for a signed-in operator and a stranger, zero Set-Cookie/Vary on the public path, and no hostile /d/ shape ever redirected to sign-in.

**Success state.** The spec's two flow-titled tests report `1 passed` each against the real harness stack, and `public-cache-boundary.json` carries the literal counts (`missThenHit: true`, `varyHeaders: 0`, `setCookieOnPublicPath: 0`, `cachedBytesVaryWithSession: false`, `redirectToSignIn: false` x6).

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — PRIMARY

> VERDICT (red-hat re-review 2026-09-15): PASS — real spec (edge07-public-cache-boundary.spec.ts:287-456: real sign-in, Buffer.compare, literal counts); artifact public-cache-boundary.json carries missThenHit true / varyHeaders 0 / setCookieOnPublicPath 0 / cachedBytesVaryWithSession false / byteCompareExit 0.

GIVEN the seeded fixture cached anonymously and the operator signed in via the real /api/auth/sign-in/email WHEN the same /d/share-e2e-figures is fetched with the live session cookie THEN the cached bytes are byte-identical to the stranger's (cmp exit 0), 0 Set-Cookie, 0 Vary on the public path — CAP-AUTH-02's poisoning/variance failure mode proven absent.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-07/edge07-public-cache-boundary.spec.ts`
- **TEST_FUNCTION:** `UC-SHELL-01/public-cache-boundary-under-the-operator-gate`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the e2e harness: real built vinext Worker 127.0.0.1:8788 + real Hono origin 127.0.0.1:4111 + real D1-backed BetterAuth session
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **VERIFY (evidence_command):** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/edge07-public-cache-boundary.spec.ts --project=chromium --grep "UC-SHELL-01/public-cache-boundary-under-the-operator-gate"`
- **GATE STEPS:** 12

**SCENARIO**

```json
{
  "id": "UC-SHELL-01/public-cache-boundary-under-the-operator-gate",
  "primary": true,
  "test_tier": "integration",
  "tier": "visible",
  "topology": "single-node",
  "verification_service": "the e2e harness: real built vinext Worker 127.0.0.1:8788 + real Hono origin 127.0.0.1:4111 + real D1-backed BetterAuth session",
  "negative_control": {
    "would_fail_if": [
      "the /d/ cache fill starts forwarding cookies after the matcher change, so the entry becomes session-aware and the operator's bytes diverge from the stranger's (cmp nonzero)",
      "the admission gate (proxy.ts:299-304) admits a response carrying Set-Cookie into caches.default, poisoning the pathname-keyed entry",
      "the spec injects cookies via addCookies instead of earning them through the real sign-in endpoint — a synthetic session cannot prove the cache boundary",
      "the Worker is stubbed or the fetch is intercepted by page.route, so no real cache MISS->HIT transition is ever exercised"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded-harness-19-docs",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET /d/share-e2e-figures no-cookie; capture body+headers (anonymous MISS)",
          "POST /api/auth/sign-in/email operator@holocron.local / holocron-e2e-operator; keep the real Set-Cookie jar",
          "GET the same /d/share-e2e-figures WITH the session cookie (session-carrying HIT)",
          "cmp both bodies; write missThenHit/varyHeaders/setCookieOnPublicPath/cachedBytesVaryWithSession to public-cache-boundary.json"
        ]
      },
      "end_state": {
        "must_observe": [
          "`cmp` exit `0` — BYTE-IDENTICAL — `\"cachedBytesVaryWithSession\": false`",
          "`0` set-cookie headers on the session-carrying response (`\"setCookieOnPublicPath\": 0`)",
          "`0` vary headers and `\"missThenHit\": true`",
          "sign-in POST `200`; body still contains `Edge Inference Cost Curves`"
        ],
        "must_not_observe": [
          "a `set-cookie` header on either `/d/` response (count not `0`)",
          "diverging bodies (`cmp` nonzero, `\"cachedBytesVaryWithSession\": true`)",
          "a `302` to `/sign-in` on the public path, or `0` cached bytes"
        ]
      }
    },
    {
      "start_ref": "bootstrapped-operator",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET /d/share-e2e-figures with `Cookie: better-auth.session_data=tampered-garbage-value`; record status, redirects, body fingerprint"
        ]
      },
      "end_state": {
        "must_observe": [
          "`200` `text/html` with `Edge Inference Cost Curves` — the public path is cookie-blind",
          "`0` redirects"
        ],
        "must_not_observe": [
          "a `302` to `/sign-in` from the tampered cookie",
          "a `500` or `0`-byte body"
        ]
      }
    }
  ]
}
```

### AC-2

> VERDICT (red-hat re-review 2026-09-15): PASS — hostile-d-shapes.json: 6 shapes 200/404/308 text/html, redirectToSignIn false x6, raw-socket byte-verbatim sweep (edge07-public-cache-boundary.spec.ts:458-521).

GIVEN the expanded operator matcher live in proxy.ts (SHELL07-004) WHEN the six sprint-06 hostile /d/ shapes are requested at the local Worker THEN each answers 200/404/308 text/html and none redirects to /sign-in.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-07/edge07-public-cache-boundary.spec.ts`
- **TEST_FUNCTION:** `UC-SHELL-01/hostile-d-shapes-stay-outside-the-operator-gate`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the e2e harness: real built vinext Worker 127.0.0.1:8788, expanded operator matcher
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **VERIFY (evidence_command):** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/edge07-public-cache-boundary.spec.ts --project=chromium --grep "UC-SHELL-01/hostile-d-shapes-stay-outside-the-operator-gate"`

**SCENARIO**

```json
{
  "id": "UC-SHELL-01/hostile-d-shapes-stay-outside-the-operator-gate",
  "primary": false,
  "test_tier": "integration",
  "tier": "visible",
  "topology": "single-node",
  "verification_service": "the e2e harness: real built vinext Worker 127.0.0.1:8788, expanded operator matcher",
  "negative_control": {
    "would_fail_if": [
      "the expanded matcher captures a /d/ path (or a normalized traversal of one), so a hostile shape 302s to /sign-in instead of resolving publicly",
      "the matcher became a negative lookahead (risk 15's banned form), silently widening the gate to the public reader",
      "the hostile shapes are asserted against a mocked Worker handler instead of the real harness stack"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded-harness-19-docs",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET /d/../api/documents",
          "GET /d/share-e2e-figures/../../admin",
          "GET /d/share-e2e-figures/assets/../../../etc/passwd",
          "GET /d/share-e2e-figures%2e%2e",
          "GET /d/share-e2e-figures%2f%2e%2e%2f",
          "GET /d/%20%20padded%20%20",
          "record status + content-type + redirectToSignIn for each shape"
        ]
      },
      "end_state": {
        "must_observe": [
          "all `6` shapes answer `200`, `404` or `308` (local Worker; no zone WAF fronts 127.0.0.1:8788)",
          "`content-type: text/html` on every shape",
          "`\"redirectToSignIn\": false` on every shape"
        ],
        "must_not_observe": [
          "a `302` to `/sign-in` on any `/d/` shape (count not `0`)",
          "a `500` or a JSON error body on any shape",
          "an empty `0`-byte response on any shape"
        ]
      }
    }
  ]
}
```

## TEST CRITERIA

| ID | Maps to | Boolean statement | Verify (evidence_command) |
|----|---------|-------------------|---------------------------|
| TC-1 | AC-1 | The public-cache boundary spec's first test reports 1 passed and writes public-cache-boundary.json with missThenHit true, varyHeaders 0, setCookieOnPublicPath 0, cachedBytesVaryWithSession false. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/edge07-public-cache-boundary.spec.ts --project=chromium --grep "UC-SHELL-01/public-cache-boundary-under-the-operator-gate"` |
| TC-2 | AC-2 | The hostile-shapes test reports 1 passed with redirectToSignIn false on all six shapes. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/edge07-public-cache-boundary.spec.ts --project=chromium --grep "UC-SHELL-01/hostile-d-shapes-stay-outside-the-operator-gate"` |
| TC-3 | AC-1 | The governed surface policy passes on this spec. | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-07/edge07-public-cache-boundary.spec.ts --policy .spec/e2e-policy/surface.json --governed` |
| TC-4 | AC-1 | The governed cold-boot policy passes on this spec. | `python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-07/edge07-public-cache-boundary.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` |
| TC-5 | AC-1 | ← PARTIAL (red-hat re-review 2026-09-15): the NAMED break (cookies into the /d/ inner fill) is empirically invisible — the page render never reads cookies — so that break produced a GREEN (cycle-1/red/ac1-red.log); the captured RED uses the gate-capture break instead and fails on a value (Expected HIT, Received "" — cycle-1/red/ac1-red-v2.log); both reverted, proxy.ts undiffed. Original statement: The RED proof exists and fails on a value: run against a deliberate temporary boundary break (cookies forwarded into the /d/ inner fill in the task worktree, reverted before commit), the identical run_cmd reports diverging bytes / a nonzero vary count — never a file-absence failure. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/edge07-public-cache-boundary.spec.ts --project=chromium --grep "UC-SHELL-01/public-cache-boundary-under-the-operator-gate"` |

## READING LIST

- `packages/web/proxy.ts` [PRIMARY PATTERN] — lines 160-172, 253-267, 288-304, 336-341. The boundary under regression: carved-slot matcher, identity-free inner request (no cookies), admission gate (200/404 + app content-type), 3xx set-cookie strip
- `packages/web/e2e/sprint-06/token-matrix-live.spec.ts` [closest analogue] — lines whole file. Same-lens api_client spec precedent: request fixture, per-case capture, artifact write, named-exception labeling
- `packages/web/scripts/verify-public-cache.mjs` [test example] — lines 600-660. MISS->HIT + PASS-line convention (gate step 13 re-runs it after this task)
- `scripts/lib/e2e-web/harness.mjs` [harness contract] — lines 160-175. EXPECTED_SEED documents:19 pin; 8788/4111 ports
- `.spec/e2e-policy/surface.json + coldboot.json` [governance] — lines banned_patterns + require_product_target_any. Must contain a /d/share-e2e- product target; must never contain addCookies/page.route/non-empty storageState

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/web/e2e/sprint-07/edge07-public-cache-boundary.spec.ts (NEW)`

**WRITE-PROHIBITED:**

- `packages/web/proxy.ts (SHELL07-004's — the code under regression, never edited by the regression proof)`
- `packages/web/e2e/sprint-07/operator-sign-in.spec.ts (SHELL07-007's locked flow spec)`
- `packages/web/e2e/sprint-07/auth-gate.spec.ts (SHELL07-004's locked flow spec)`
- `.spec/e2e-policy/** (SHELL07-012's)`
- `Any file not explicitly listed in write_allowed`

## AGENT INSTRUCTIONS

RED first, failing on a VALUE: in the task worktree temporarily forward cookies into the /d/ inner fill (one-line proxy.ts mutation, REVERTED, never committed — proxy.ts stays out of the diff), run the AC-1 command, capture the diverging-bytes/nonzero-vary failure to .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/public-cache-boundary.red.log (file-absence is NOT a RED). Revert, go green against the untouched boundary, refactor.

## ORCHESTRATOR VERIFICATION PROTOCOL

1. After each RED claim: run the AC's `evidence_command` (or the documented pre-state run) and confirm the captured log fails on a VALUE — file-absence failures are rejected.
2. After each GREEN claim: run the same `evidence_command` and confirm exit 0 plus the artifact's literal values from DONE WHEN.
3. Track per-requirement state by the stable AC-N/TC-N ids in the REQUIREMENT-CONTRACT below (verify is normalized to null there; `evidence_command` carries the runnable proof command).
4. Gate compliance: `git diff --name-only` ⊆ WRITE-ALLOWED before review dispatch.

## AGENT ASSIGNMENT

- **planner:** cloudflare-workers-planner — authored this task against the live repo (proxy.ts anchors verified 2026-09-14).
- **implementer:** cloudflare-workers-implementer — the SPRINT.md table's Agent for this id.
- **reviewer:** cloudflare-workers-reviewer — the planner's triad reviewer (binding/CPU/anti-stub lens).

## EVIDENCE GATES

- AC-1 run reports 1 passed and public-cache-boundary.json records missThenHit true, varyHeaders 0, setCookieOnPublicPath 0, cachedBytesVaryWithSession false
- AC-2 run reports 1 passed with redirectToSignIn false on all 6 shapes
- Spec verify + `pnpm --filter @holocron/web run typecheck` + `pnpm --filter @holocron/web run lint` all clean
- git diff --name-only ⊆ write_allowed (the spec file only)
- `pnpm --filter @holocron/web run typecheck` — exit 0; `pnpm --filter @holocron/web run lint` — exit 0

## REVIEW CRITERIA

**Must pass:**
- One test per AC; both verifies select this task's own spec file
- RED evidence: the deliberate-break log fails on a value; mutation absent from the final diff
- Artifact shows the literal counts (0/0/true/false), not just exit 0
- No banned pattern in the spec source
- git diff --name-only ⊆ write_allowed

**Should verify:**
- cmp is byte-exact (Buffer compare), not status equality
- Six shapes match sprint-06's set; doubly-encoded asserted by its local outcome
- Tampered-cookie case proves cookie-blindness

## DEPENDENCIES

- **Depends on:** SHELL07-004, SHELL07-007
- **Blocks:** — (final wave of the sprint's deployed leg)

## NOTES

- FLOW OWNERSHIP: both ACs carry flow_ref null (EDGE-008 precedent — an ADDITIONAL task-scoped regression sweep, dedupe not demotion). The locked flows stay singly owned: operator-sign-in.spec.ts by SHELL07-007, auth-gate.spec.ts by SHELL07-004.

- VALIDATOR NOTE (for the orchestrator, not the implementer): flow_coverage_check.py's FEATURE loop requires a non-null flow_ref on every behavioral AC of a task_type=FEATURE task; this task is FEATURE in SPRINT.md's frozen table AND carries flow_ref null by dispatch ruling. If TRIPWIRE 4 flags SHELL07-011/AC-1 with FLOW_PROOF_UNOWNED/FLOW_REF_UNRESOLVED, the sanctioned resolution is re-typing this entry INFRA at consolidation (the dispatch's own parenthetical types it INFRA; EDGE-008 is the passing precedent) — NOT binding one of the locked flows to this spec, which would produce FLOW_PROOF_MISMATCH and double-ownership.

- Gate step 12 is SHARED evidence with SHELL07-004 (its byte-identity half) — this task owns the cache-boundary reading of it; step 13 additionally re-runs verify:public-cache after this task lands.

- **Gate-step bindings:** AC-1 feeds step 12 (SHARED with SHELL07-004 — this task owns the cache-boundary reading); step 13 re-runs `verify:public-cache` after this task lands; AC-2's live-zone counterpart is step 16 (SHELL07-013's hostile-freeze case).
- **Type correction record:** the SPRINT.md frozen table cell reads FEATURE; consolidation re-typed this entry INFRA (the dispatch's own parenthetical, and the EDGE-008 precedent for a task-scoped regression sweep with `flow_ref: null` ACs). TDD_MODE stays `red_first` — the task authors a spec, and its RED ceremony is the deliberate boundary break defined in AGENT INSTRUCTIONS. Nothing else changed: id, title, agent, points, wave and write_allowed are exactly the merged artifact's.

## REQUIREMENT-CONTRACT v1 (machine-readable)

<!-- REQUIREMENT-CONTRACT v1
```json
{
  "version": "1",
  "task_id": "SHELL07-011",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "seeded-harness-19-docs": {
      "description": "The managed e2e stack (pnpm e2e:web) cold-booted: real Postgres, the real Hono origin on 127.0.0.1:4111, the built vinext Worker on 127.0.0.1:8788 with the expanded operator matcher live (SHELL07-004), seeded by the real CLI; the public fixture document exists at token share-e2e-figures.",
      "seed_method": "cli",
      "records": [
        "seed self-report prints \"documents\":19 (E2E_DOCUMENT_COUNT=19, seed-e2e.ts:93,358; harness pins EXPECTED_SEED documents:19, harness.mjs:167)",
        "GET /d/share-e2e-figures anonymous answers 200 text/html with `Edge Inference Cost Curves` in the body, 0 set-cookie, 0 redirects",
        "the proxy matcher carries the operator routes AND /d/:token (proxy.ts:160-172's carved slot re-added by SHELL07-004)"
      ]
    },
    "bootstrapped-operator": {
      "description": "The e2e operator account exists in the Worker's D1 (holocron-web-auth), created by SHELL07-005 through the real BetterAuth sign-up endpoint — never a hand-inserted hash row — so a real sign-in mints real better-auth.session_token/session_data cookies.",
      "seed_method": "public_api",
      "records": [
        "POST /api/auth/sign-in/email with operator@holocron.local / holocron-e2e-operator answers 200 and sets `better-auth.session_token=` + `better-auth.session_data=` (HttpOnly, SameSite=Lax)",
        "exactly 1 operator row in D1; scrypt hash written by BetterAuth itself"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the seeded fixture cached anonymously and the operator signed in via the real /api/auth/sign-in/email WHEN the same /d/share-e2e-figures is fetched with the live session cookie THEN the cached bytes are byte-identical to the stranger's (cmp exit 0), 0 Set-Cookie, 0 Vary on the public path — CAP-AUTH-02's poisoning/variance failure mode proven absent.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-07/edge07-public-cache-boundary.spec.ts",
      "test_function": "UC-SHELL-01/public-cache-boundary-under-the-operator-gate",
      "test_tier": "integration",
      "verification_service": "the e2e harness: real built vinext Worker 127.0.0.1:8788 + real Hono origin 127.0.0.1:4111 + real D1-backed BetterAuth session",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "unit_test_justified": null,
      "gate_steps": [
        12
      ],
      "maps_to_ac": null,
      "scenario": {
        "id": "UC-SHELL-01/public-cache-boundary-under-the-operator-gate",
        "primary": true,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "the e2e harness: real built vinext Worker 127.0.0.1:8788 + real Hono origin 127.0.0.1:4111 + real D1-backed BetterAuth session",
        "negative_control": {
          "would_fail_if": [
            "the /d/ cache fill starts forwarding cookies after the matcher change, so the entry becomes session-aware and the operator's bytes diverge from the stranger's (cmp nonzero)",
            "the admission gate (proxy.ts:299-304) admits a response carrying Set-Cookie into caches.default, poisoning the pathname-keyed entry",
            "the spec injects cookies via addCookies instead of earning them through the real sign-in endpoint — a synthetic session cannot prove the cache boundary",
            "the Worker is stubbed or the fetch is intercepted by page.route, so no real cache MISS->HIT transition is ever exercised"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded-harness-19-docs",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET /d/share-e2e-figures no-cookie; capture body+headers (anonymous MISS)",
                "POST /api/auth/sign-in/email operator@holocron.local / holocron-e2e-operator; keep the real Set-Cookie jar",
                "GET the same /d/share-e2e-figures WITH the session cookie (session-carrying HIT)",
                "cmp both bodies; write missThenHit/varyHeaders/setCookieOnPublicPath/cachedBytesVaryWithSession to public-cache-boundary.json"
              ]
            },
            "end_state": {
              "must_observe": [
                "`cmp` exit `0` — BYTE-IDENTICAL — `\"cachedBytesVaryWithSession\": false`",
                "`0` set-cookie headers on the session-carrying response (`\"setCookieOnPublicPath\": 0`)",
                "`0` vary headers and `\"missThenHit\": true`",
                "sign-in POST `200`; body still contains `Edge Inference Cost Curves`"
              ],
              "must_not_observe": [
                "a `set-cookie` header on either `/d/` response (count not `0`)",
                "diverging bodies (`cmp` nonzero, `\"cachedBytesVaryWithSession\": true`)",
                "a `302` to `/sign-in` on the public path, or `0` cached bytes"
              ]
            }
          },
          {
            "start_ref": "bootstrapped-operator",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET /d/share-e2e-figures with `Cookie: better-auth.session_data=tampered-garbage-value`; record status, redirects, body fingerprint"
              ]
            },
            "end_state": {
              "must_observe": [
                "`200` `text/html` with `Edge Inference Cost Curves` — the public path is cookie-blind",
                "`0` redirects"
              ],
              "must_not_observe": [
                "a `302` to `/sign-in` from the tampered cookie",
                "a `500` or `0`-byte body"
              ]
            }
          }
        ]
      },
      "evidence_command": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/edge07-public-cache-boundary.spec.ts --project=chromium --grep \"UC-SHELL-01/public-cache-boundary-under-the-operator-gate\"",
      "verify": null
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the expanded operator matcher live in proxy.ts (SHELL07-004) WHEN the six sprint-06 hostile /d/ shapes are requested at the local Worker THEN each answers 200/404/308 text/html and none redirects to /sign-in.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-07/edge07-public-cache-boundary.spec.ts",
      "test_function": "UC-SHELL-01/hostile-d-shapes-stay-outside-the-operator-gate",
      "test_tier": "integration",
      "verification_service": "the e2e harness: real built vinext Worker 127.0.0.1:8788, expanded operator matcher",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "unit_test_justified": null,
      "gate_steps": [],
      "maps_to_ac": null,
      "scenario": {
        "id": "UC-SHELL-01/hostile-d-shapes-stay-outside-the-operator-gate",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "the e2e harness: real built vinext Worker 127.0.0.1:8788, expanded operator matcher",
        "negative_control": {
          "would_fail_if": [
            "the expanded matcher captures a /d/ path (or a normalized traversal of one), so a hostile shape 302s to /sign-in instead of resolving publicly",
            "the matcher became a negative lookahead (risk 15's banned form), silently widening the gate to the public reader",
            "the hostile shapes are asserted against a mocked Worker handler instead of the real harness stack"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded-harness-19-docs",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET /d/../api/documents",
                "GET /d/share-e2e-figures/../../admin",
                "GET /d/share-e2e-figures/assets/../../../etc/passwd",
                "GET /d/share-e2e-figures%2e%2e",
                "GET /d/share-e2e-figures%2f%2e%2e%2f",
                "GET /d/%20%20padded%20%20",
                "record status + content-type + redirectToSignIn for each shape"
              ]
            },
            "end_state": {
              "must_observe": [
                "all `6` shapes answer `200`, `404` or `308` (local Worker; no zone WAF fronts 127.0.0.1:8788)",
                "`content-type: text/html` on every shape",
                "`\"redirectToSignIn\": false` on every shape"
              ],
              "must_not_observe": [
                "a `302` to `/sign-in` on any `/d/` shape (count not `0`)",
                "a `500` or a JSON error body on any shape",
                "an empty `0`-byte response on any shape"
              ]
            }
          }
        ]
      },
      "evidence_command": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/edge07-public-cache-boundary.spec.ts --project=chromium --grep \"UC-SHELL-01/hostile-d-shapes-stay-outside-the-operator-gate\"",
      "verify": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The public-cache boundary spec's first test reports 1 passed and writes public-cache-boundary.json with missThenHit true, varyHeaders 0, setCookieOnPublicPath 0, cachedBytesVaryWithSession false.",
      "maps_to_ac": "AC-1",
      "evidence_command": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/edge07-public-cache-boundary.spec.ts --project=chromium --grep \"UC-SHELL-01/public-cache-boundary-under-the-operator-gate\"",
      "verify": null
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The hostile-shapes test reports 1 passed with redirectToSignIn false on all six shapes.",
      "maps_to_ac": "AC-2",
      "evidence_command": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/edge07-public-cache-boundary.spec.ts --project=chromium --grep \"UC-SHELL-01/hostile-d-shapes-stay-outside-the-operator-gate\"",
      "verify": null
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "The governed surface policy passes on this spec.",
      "maps_to_ac": "AC-1",
      "evidence_command": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-07/edge07-public-cache-boundary.spec.ts --policy .spec/e2e-policy/surface.json --governed",
      "verify": null
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "The governed cold-boot policy passes on this spec.",
      "maps_to_ac": "AC-1",
      "evidence_command": "python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-07/edge07-public-cache-boundary.spec.ts --policy .spec/e2e-policy/coldboot.json --governed",
      "verify": null
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "The RED proof exists and fails on a value: run against a deliberate temporary boundary break (cookies forwarded into the /d/ inner fill in the task worktree, reverted before commit), the identical run_cmd reports diverging bytes / a nonzero vary count — never a file-absence failure.",
      "maps_to_ac": "AC-1",
      "evidence_command": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/edge07-public-cache-boundary.spec.ts --project=chromium --grep \"UC-SHELL-01/public-cache-boundary-under-the-operator-gate\"",
      "verify": null
    }
  ]
}
```
-->

## Handoff

```json
{
  "task": "SHELL07-011",
  "commit_sha": "5edfad8a5ac4c8f5ac6b8a020631f415ec745758",
  "done": "Landed one new source file, packages/web/e2e/sprint-07/edge07-public-cache-boundary.spec.ts (521 lines, two tests), committed at 5edfad8a on kb-run-sprint/sprint-07-.../SHELL07-011 and merged to main as 1b4b36b1; proxy.ts is byte-identical to trunk. AC-1 (UC-SHELL-01/public-cache-boundary-under-the-operator-gate) proves the boundary under the expanded matcher: a stranger's cold-cache MISS, a real sign-in via POST /api/auth/sign-in/email with earned (never injected) cookies, a session-carrying re-fetch answered as a real HIT with byte-identical bytes (Buffer.compare exit 0, identical SHA-256), 0 Set-Cookie, 0 Vary, and a tampered session_data cookie staying cookie-blind (200 html, seeded title, 0 redirects); AC-2 (UC-SHELL-01/hostile-d-shapes-stay-outside-the-operator-gate) sweeps the six sprint-06 hostile /d/ shapes byte-verbatim over a raw socket, all 404/200/308 text/html with redirectToSignIn false x6. Evidence: .tmp/SHELL07-011/cycle-1/ (red/, green/, RUN-CONDITIONS.txt), the artifacts public-cache-boundary.json and hostile-d-shapes.json, and the task-named .tmp/sprint-07-.../e2e-evidence/public-cache-boundary.red.log; all ran against the real held managed stack (built Worker on wrangler-local workerd, real Hono origin, real seeded Postgres documents=19, real D1 BetterAuth), with verify:public-cache re-run per case, typecheck 0, biome clean, and the governed surface + coldboot policies passing.",
  "deviations": [
    "TC-5's named RED break (cookies forwarded into the /d/ inner fill, proxy.ts fill block) is empirically invisible through the scripted sequence — I applied it, confirmed it in the served bundle, and it PASSED (cycle-1/red/ac1-red.log), so the captured RED instead uses the task BACKGROUND's second CAP-AUTH-02 failure mode (the session-aware operator branch capturing session-carrying /d/ paths in the proxy() outer condition), which fails the identical evidence_command on a value (Expected \"HIT\", Received \"\", cycle-1/red/ac1-red-v2.log); both breaks were reverted before commit and proxy.ts carries no diff.",
    "Environment pins per the SHELL07-002/009 precedent: worker port pinned to 8789 (8788 was held by the sibling SHELL07-010 stack) and a private postgresql@18 cluster on 127.0.0.1:5499 hosting a database NAMED holocron_nonprod (the shared 5432 cluster's advisory lock was held by the sibling run), all recorded in .tmp/SHELL07-011/cycle-1/RUN-CONDITIONS.txt.",
    "The task's success state wants redirectToSignIn false x6 inside public-cache-boundary.json, but the six-shape sweep belongs to test 2, so those values live in hostile-d-shapes.json while public-cache-boundary.json carries AC-1's four counts plus the tamperedCookie block."
  ],
  "concerns": [
    "AC-1's MISS poll waits out the 60s entry TTL when a prior lane fetched /d/share-e2e-figures recently (edge07-public-cache-boundary.spec.ts:309-317), so a re-run against a warm stack is slow (~70s) rather than flaky — a timeout bump beyond the current 300s would only matter on heavily loaded machines.",
    "AC-2's raw-socket sweep depends on workerd not normalizing literal dot-segments before proxy runs; a workerd upgrade that pre-normalizes would turn shapes into operator-route captures (302 /sign-in) and AC-2 would fail — treat that failure as a real boundary finding, never a retry.",
    "Re-running the evidence commands requires the stack pins (8789, private cluster) or a free 8788 with the shared nonprod lock free; sibling task stacks holding 8788 or the advisory key will fail-closed the harness at boot.",
    "verify-public-cache.mjs --case cache-state-observable false-alarms on a warm entry (expected MISS, got HIT) when run out of boot order by hand; the harness's boot-time cache clear protects its own gate."
  ],
  "findings": [
    "The /d/ page render is cookie-blind two layers below the boundary — app/(public)/d/[token]/page.tsx:151 reads headers() only for host/proto — so a session-aware FILL cannot change bytes or headers on the wire; CAP-AUTH-02's real poisoning surface is the matcher/gate capture and the cache-admission gate, not fill credentials.",
    "wrangler dev hot-reload is nondeterministic for rebuilt hashed chunks: it reloaded after the v1 rebuild but never picked up the v2 rebuild, so swapping boundary code mid-hold requires a harness reboot (the harness rebuilds at boot).",
    "The origin's runtime guard requires the database NAME holocron_nonprod (packages/platform/src/db/connection.ts:138) while the seed gate accepts holocron_test* (packages/platform/src/db/seed.ts:31), so a private-cluster run must name its database holocron_nonprod, and pgvector on this machine is built only for postgresql@18 — an initdb from any other install fails the seed with 'extension vector is not available'.",
    "The contracted evidence_command's repo-root-relative positional path (packages/web/e2e/...) does not exist relative to the packages/web cwd, but Playwright treats it as a regex against absolute test paths, so it selects exactly this spec."
  ],
  "scope_impact": [
    {"target": "SHELL07-011", "found": "TC-5 names a RED break (cookies into the /d/ inner fill) that provably cannot fail through AC-1's scripted order because the public page render never reads cookies, and the stranger's anonymous fill means the session-carrying request only ever HITs.", "change": "Reword TC-5 in TASK-SHELL07-011.md to name the session-carrying gate-capture break (or codify the two-attempt ceremony: invisible-literal-break attempt logged, observable-capture break captured) so the next implementer or a re-run does not re-derive it."},
    {"target": "GATE:UC-SHELL-01", "found": "Gate step 13 says 're-runs verify:public-cache', but the script exits 2 with usage unless given --case <name>, and content cases need VERIFY_WORKER_URL/VERIFY_ORIGIN_URL pins when the worker is not on 8788.", "change": "Update the gate step text to name the runnable invocations (node scripts/verify-public-cache.mjs --case document-200|document-404|public-privacy|cache-state-observable with the pinned env) rather than the bare package script."},
    {"target": "ROADMAP", "found": "ROADMAP.md step 32 documents the private-port cold-boot but not the private-cluster requirement for parallel task runs (shared 5432 advisory lock is cluster-wide, and the origin requires the holocron_nonprod database name).", "change": "Add one sentence to the step-32 note: parallel e2e runs should boot a private postgresql@18 cluster (pgvector required) whose database is named holocron_nonprod, as recorded in .tmp/SHELL07-011/cycle-1/RUN-CONDITIONS.txt."}
  ],
  "feedback": [
    "INFRA regression tasks that mandate a specific temporary break should pick one the scripted sequence can actually observe (or accept the two-attempt ceremony as valid RED evidence) — a break that is invisible on the wire produces a green 'RED' and burns a boot cycle discovering it.",
    "The task file's VERIFY line names the bare `verify:public-cache` script, which is a usage-error without --case; quoting the per-case commands in the task file would remove a discovery step for the next implementer."
  ]
}
```
