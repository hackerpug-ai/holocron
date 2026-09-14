# TASK: SHELL07-011 — Public-cache boundary regression under the expanded operator matcher (CAP-AUTH-02): session-carrying /d/ requests cannot poison or vary the public cache

> **Sprint:** [sprint-07-the-operator-signs-in-once-and-reaches-his-own-library](./SPRINT.md)
> **Agent:** planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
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
| TC-5 | AC-1 | The RED proof exists and fails on a value: run against a deliberate temporary boundary break (cookies forwarded into the /d/ inner fill in the task worktree, reverted before commit), the identical run_cmd reports diverging bytes / a nonzero vary count — never a file-absence failure. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/edge07-public-cache-boundary.spec.ts --project=chromium --grep "UC-SHELL-01/public-cache-boundary-under-the-operator-gate"` |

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
