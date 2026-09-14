# TASK: EDGE-008 — Live-zone token-matrix contract sweep post-cutover, plus the reachable-surface security holdout

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** cloudflare-workers-implementer · **Type:** INFRA · **Points:** 3 · **Wave:** F
> **Status:** ✅ Completed
> **Commit:** 2f9f51001bfa61a8ce2e72fca4f8309071b36bf1
> **Priority:** P0 · **Assignee:** cloudflare-workers-implementer · **Proposed by:** cloudflare-workers-planner
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

An ADDITIONAL live-zone api_client sweep — NOT the primary owner of the-token-path-has-exactly-two-outcomes-and-no-third (that is nextjs-planner's local token-path-outcomes.spec.ts, whose revoked case needs a seeded fixture only the local database has). This spec re-runs the same two-outcome contract against the real production hostname post-cutover, plus the security holdout's four hostile-path shapes, and names the one shape Cloudflare's own zone edge blocks before any Worker runs.

## Why

The locked flow's primary proof runs locally because it needs a revocable seeded fixture; nothing proves the SAME contract holds on the real, now-cut-over zone, where the only reachable cases are the ones production actually contains (no revoked case available). This task closes that gap and is EDGE-008's own, narrower thing to prove — dedupe, not demotion.

## How to verify

- **AC-1:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone"` — exit 0
- **AC-2:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception"` — exit 0

## Scope

**WRITE-ALLOWED:**

- `packages/web/e2e/sprint-06/token-matrix-live.spec.ts (NEW)`

**WRITE-PROHIBITED:**

- packages/web/e2e/sprint-06/token-path-outcomes.spec.ts
- packages/web/e2e/sprint-06/circulating-links.spec.ts
- packages/web/wrangler.jsonc
- packages/docs-reader/**
- Any file not explicitly listed in write_allowed

## CRITICAL CONSTRAINTS (Never tier)

- MUST run only against the live production hostname (https://docs.holocrnlib.com), never a local override — no E2E_BASE_URL assignment, no localhost fallback.

- MUST use the request fixture only (api_client) — no browser navigation, matching the governed surface allowlist's `request.get(.../d/share-e2e-` pattern class.

- MUST assert the doubly-encoded-slash traversal shape (`%2f%2e%2e%2f`) as an ACCEPTED, NAMED EXCEPTION returning HTTP 400 from Cloudflare's own edge — never silently pass it as a two-outcome success, and never treat the spec's own encounter with it as a spec bug.

- NEVER open a Configuration Rule / WAF exception, and never recommend the human do so from this spec, to make the doubly-encoded-slash case return 404 instead of 400 — the app-level grammar already forbids real traversal via a literal `/`; weakening the WAF to satisfy one synthetic literal is not recommended.

- NEVER write against or depend on packages/web/e2e/sprint-06/token-path-outcomes.spec.ts (nextjs-planner's file) — this spec proves its own, narrower live-zone claim on its own terms.

- STRICTLY: only the never-minted and malformed/traversal cases are reachable live post-cutover from this task (no revoked case exists in production); the spec must say so in its own header rather than silently omitting the valid-revoked row.

## SPECIFICATION

**Objective.** Prove the two-outcome token contract and the hostile-path holdout still hold on the real, now-cut-over production zone — and name the one shape Cloudflare's own edge blocks before any Worker runs.

**Success state.** `token-matrix-live.spec.ts` reports `1 passed` for each of its two flow-titled tests against `https://docs.holocrnlib.com`, with the per-case status and content-type capture landing under the sprint evidence directory, and the doubly-encoded-slash case asserted as an explicit, labeled 400.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — PRIMARY

ADDITIONAL live-zone proof, not the primary owner of this flow id (nextjs-planner's token-path-outcomes.spec.ts is primary). GIVEN the live zone post-cutover WHEN the valid-public case, never-minted, whitespace-padded and malformed cases are requested at /d/<token> against the real hostname THEN each yields exactly one of two outcomes (document 200 or withdrawn 404, both text/html); the valid-revoked case is not reachable here (no revoked document exists in production) and the spec's own header states that plainly rather than omitting it silently.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-06/token-matrix-live.spec.ts`
- **TEST_FUNCTION:** `EDGE-008/the-two-outcome-contract-holds-on-the-live-zone`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the real deployed Worker on the live docs.holocrnlib.com hostname, post-cutover
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone"`
- **GATE STEPS:** 26, 24

**SCENARIO**

```json
{
  "primary": true,
  "test_tier": "integration",
  "tier": "visible",
  "topology": "single-node",
  "verification_service": "real deployed Worker on the live zone",
  "negative_control": {
    "would_fail_if": [
      "any reachable case returns a redirect to /sign-in, a JSON error body, or a 500",
      "the spec is run against a local override instead of the real production hostname",
      "the missing valid-revoked case is silently dropped instead of documented in the spec header",
      "the live hostname is replaced by a local override or a static fixture server, so the spec proves nothing about the deployed Worker"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "live-zone-post-cutover",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET /d/<gateToken> (valid-public)",
          "GET /d/share-e2e-neverminted (never-minted)",
          "GET /d/%20%20padded%20%20 (whitespace-padded)",
          "GET /d/malformed!!! (malformed)",
          "record status and content-type for each"
        ]
      },
      "end_state": {
        "must_observe": [
          "valid-public case: `200`, `text/html`, body contains the gate document's title",
          "the other three reachable cases: `404`, `text/html`, withdrawn body"
        ],
        "must_not_observe": [
          "a redirect to `/sign-in` on any case",
          "a JSON body or `500` on any case",
          "an empty `200` response"
        ]
      }
    }
  ],
  "id": "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone"
}
```

### AC-2

GIVEN the security holdout's hostile-path shapes WHEN /d/../api/documents, /d/<gateToken>/../../admin, /d/<gateToken>/assets/../../../etc/passwd, and a single-encoded reachable traversal segment are requested THEN each resolves to the document or withdrawn outcome, never an authenticated route; the doubly-encoded-slash shape (/d/<gateToken>%2f%2e%2e%2f) is separately requested and asserted to return HTTP 400 from Cloudflare's own edge, and the spec labels this a named, accepted exception rather than a failure or a silent pass.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-06/token-matrix-live.spec.ts`
- **TEST_FUNCTION:** `EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the real deployed Worker on the live docs.holocrnlib.com hostname, post-cutover
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception"`
- **GATE STEPS:** 24, 26

**SCENARIO**

```json
{
  "primary": false,
  "test_tier": "integration",
  "tier": "visible",
  "topology": "single-node",
  "verification_service": "real deployed Worker on the live zone + Cloudflare's own zone-level edge",
  "negative_control": {
    "would_fail_if": [
      "any hostile path reaches an authenticated route or a non-html body",
      "the doubly-encoded-slash case is asserted to return 404 (it does not, and forcing that assertion would make the spec flaky against the zone's own WAF, not the Worker)",
      "the doubly-encoded-slash 400 is silently swallowed instead of explicitly asserted and labeled",
      "the hostile paths are asserted against a stubbed handler or a mocked fetch rather than the real zone edge"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "live-zone-post-cutover",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET /d/../api/documents",
          "GET /d/<gateToken>/../../admin",
          "GET /d/<gateToken>/assets/../../../etc/passwd",
          "GET /d/<gateToken>%2e%2e (single-encoded, reachable)",
          "GET /d/<gateToken>%2f%2e%2e%2f (doubly-encoded, zone-edge-blocked)"
        ]
      },
      "end_state": {
        "must_observe": [
          "the four reachable hostile paths each return `200` or `404`, `text/html`, never authenticated content",
          "the doubly-encoded-slash request returns HTTP `400` from Cloudflare's own edge page, asserted explicitly and labeled as a named exception"
        ],
        "must_not_observe": [
          "a `302` to `/sign-in` on any path",
          "a `500` on any path",
          "the doubly-encoded-slash case silently omitted from the spec's assertions",
          "an empty response body on any path, or a 0 status from a request that never left the client"
        ]
      }
    }
  ],
  "id": "EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception"
}
```

## TEST CRITERIA

| ID | Maps to | Boolean statement | Verify |
|----|---------|-------------------|--------|
| TC-1 | AC-1 | The live-zone token-matrix sweep exits 0 and reports 1 passed against the real production hostname post-cutover. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone"` |
| TC-2 | AC-2 | The reachable-surface holdout sweep exits 0, including the explicit named-exception assertion on the doubly-encoded-slash shape. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception"` |
| TC-3 | AC-1 | The governed surface policy passes on this spec. | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --policy .spec/e2e-policy/surface.json --governed` |
| TC-4 | AC-1 | The RED proof exists: the identical run_cmd against the pre-cutover zone fails because the incumbent's malformed-case handling differs and no x-holocron-cache attribution exists. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone"` |

## READING LIST

- `packages/web/e2e/sprint-06/token-path-outcomes.spec.ts` — The PRIMARY owner of this flow id — read only to avoid duplicating its assertions or its title; never write to it.
- `.spec/scenarios/UC-READ-06/the-token-path-cannot-be-used-to-reach-anything-but-a-document.scenario.md` — The holdout this task's AC-2 sweeps, including the four literal hostile-path shapes.
- `.spec/e2e-policy/surface.json` — The governed allowlist this api_client spec must match (request.get(.../d/share-e2e- pattern class).

## DESIGN

**Pattern.** One additional live-zone Playwright spec, api_client only, run post-cutover, structured as two flow-titled tests: the two-outcome matrix (dedupe-safe, flow_ref null) and the reachable-surface holdout with its one named zone-edge exception.

**Anti-pattern.** Asserting the doubly-encoded-slash case as a Worker-code defect and trying to 'fix' it in packages/web — it is a zone-level Cloudflare WAF behavior, independent of which Worker answers, verified live and reproducible before this sprint began.

**Interaction notes.**

- Bound to gate step 26; also feeds evidence for gate step 24 alongside READ06-002 without owning that step.
- Runs after EDGE-007 only — there is no valid live-zone state to sweep before the cutover completes.

## AGENT INSTRUCTIONS (TDD flow per AC)

For each AC in order: write the failing assertion FIRST, capture the RED log under `.tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/e2e-evidence/`, then implement the minimum that turns it green, then refactor. A file-absence failure (`no tests found`, `MODULE_NOT_FOUND`) is NOT an accepted RED proof — the assertion must fail on a VALUE.

**RED PROOF.** `tdd_mode: red_first`. Write `token-matrix-live.spec.ts` and run it BEFORE EDGE-007's cutover, capturing the failure to the evidence directory. It fails for a real reason, not a missing-file reason: the incumbent answers the live hostname, stamps no `x-holocron-cache` header, and does not share the rewritten Worker's malformed-token handling. Do not stub the hostname, do not set `E2E_BASE_URL`, and do not weaken an assertion to make the pre-cutover run pass.

## VERIFICATION GATES

- **live two-outcome sweep:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone"` — 1 passed; evidence captured under the sprint evidence directory
- **reachable-surface holdout:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception"` — 1 passed, including the explicit 400 assertion labeled as a named exception
- **governed surface:** `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --policy .spec/e2e-policy/surface.json --governed` — PASS, exit 0
- **governed coldboot:** `python3 ~/Projects/brain/tools/coldboot/coldboot_check.py --test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` — PASS, exit 0
- **RED captured:** `the same run_cmd, executed before EDGE-007's cutover` — fails against the incumbent; the log is written to the evidence directory

## REVIEW CRITERIA

- Confirm the spec targets the live hostname literally. Any `E2E_BASE_URL` assignment or localhost fallback voids the whole task — it would re-prove READ06-002's local claim and prove nothing about the zone.
- Confirm the request fixture only — no `page.goto`. A browser navigation here breaks the governed surface allowlist.
- Confirm the doubly-encoded-slash case is asserted as a 400 AND labeled in the spec as a named, accepted exception. Silently passing it, or asserting 404, are both failures.
- Confirm the spec's own header states plainly that no valid-revoked case is reachable in production, rather than omitting that row.
- Confirm no WAF or Configuration Rule change was made or recommended to accommodate the synthetic traversal literal.
- Confirm `token-path-outcomes.spec.ts` and `circulating-links.spec.ts` are untouched in the diff.
- Confirm the RED log predates the cutover and fails for a behavioral reason, not a missing file.

## DEPENDENCIES

- **Depends on:** EDGE-007
- **Blocks:** —

## NOTES

- FLOW OWNERSHIP: both ACs correctly carry `flow_ref: null`. READ06-002's `token-path-outcomes.spec.ts` is the primary owner of `UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third`, because its revoked case needs a seeded fixture only the local database has. This is an ADDITIONAL live-zone sweep — dedupe, not demotion. The lens proposed it that way unprompted.

- The doubly-encoded-slash 400 was verified live, twice, before this sprint began, and is independent of which Worker answers. It is zone-level Cloudflare behavior, not a defect in packages/web.

## REQUIREMENT-CONTRACT v1 (machine-readable)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "EDGE-008",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "live-zone-post-cutover": {
      "description": "The real production hostname docs.holocrnlib.com, now served by holocron-web (post EDGE-007), carrying at least one real, currently-shared, figure-bearing document (EDGE-006's gate token) usable as the valid-public case.",
      "seed_method": "recorded_external",
      "records": [
        "EDGE-007 AC-2: docs.holocrnlib.com answers the gate token with 200, x-holocron-cache, and the correct figure count",
        "verified live, twice, independent of which Worker answers: `/d/..%2f..%2fetc`-shaped requests return HTTP 400 from Cloudflare's own edge before any Worker executes; a single `%2f` segment reaches a Worker and resolves normally"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "ADDITIONAL live-zone proof, not the primary owner of this flow id (nextjs-planner's token-path-outcomes.spec.ts is primary). GIVEN the live zone post-cutover WHEN the valid-public case, never-minted, whitespace-padded and malformed cases are requested at /d/<token> against the real hostname THEN each yields exactly one of two outcomes (document 200 or withdrawn 404, both text/html); the valid-revoked case is not reachable here (no revoked document exists in production) and the spec's own header states that plainly rather than omitting it silently.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-06/token-matrix-live.spec.ts",
      "test_function": "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep \"EDGE-008/the-two-outcome-contract-holds-on-the-live-zone\"",
      "test_tier": "integration",
      "verification_service": "the real deployed Worker on the live docs.holocrnlib.com hostname, post-cutover",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "unit_test_justified": null,
      "scenario": {
        "primary": true,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real deployed Worker on the live zone",
        "negative_control": {
          "would_fail_if": [
            "any reachable case returns a redirect to /sign-in, a JSON error body, or a 500",
            "the spec is run against a local override instead of the real production hostname",
            "the missing valid-revoked case is silently dropped instead of documented in the spec header",
            "the live hostname is replaced by a local override or a static fixture server, so the spec proves nothing about the deployed Worker"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "live-zone-post-cutover",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET /d/<gateToken> (valid-public)",
                "GET /d/share-e2e-neverminted (never-minted)",
                "GET /d/%20%20padded%20%20 (whitespace-padded)",
                "GET /d/malformed!!! (malformed)",
                "record status and content-type for each"
              ]
            },
            "end_state": {
              "must_observe": [
                "valid-public case: `200`, `text/html`, body contains the gate document's title",
                "the other three reachable cases: `404`, `text/html`, withdrawn body"
              ],
              "must_not_observe": [
                "a redirect to `/sign-in` on any case",
                "a JSON body or `500` on any case",
                "an empty `200` response"
              ]
            }
          }
        ],
        "id": "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone"
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the security holdout's hostile-path shapes WHEN /d/../api/documents, /d/<gateToken>/../../admin, /d/<gateToken>/assets/../../../etc/passwd, and a single-encoded reachable traversal segment are requested THEN each resolves to the document or withdrawn outcome, never an authenticated route; the doubly-encoded-slash shape (/d/<gateToken>%2f%2e%2e%2f) is separately requested and asserted to return HTTP 400 from Cloudflare's own edge, and the spec labels this a named, accepted exception rather than a failure or a silent pass.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-06/token-matrix-live.spec.ts",
      "test_function": "EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep \"EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception\"",
      "test_tier": "integration",
      "verification_service": "the real deployed Worker on the live docs.holocrnlib.com hostname, post-cutover",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "unit_test_justified": null,
      "scenario": {
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real deployed Worker on the live zone + Cloudflare's own zone-level edge",
        "negative_control": {
          "would_fail_if": [
            "any hostile path reaches an authenticated route or a non-html body",
            "the doubly-encoded-slash case is asserted to return 404 (it does not, and forcing that assertion would make the spec flaky against the zone's own WAF, not the Worker)",
            "the doubly-encoded-slash 400 is silently swallowed instead of explicitly asserted and labeled",
            "the hostile paths are asserted against a stubbed handler or a mocked fetch rather than the real zone edge"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "live-zone-post-cutover",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET /d/../api/documents",
                "GET /d/<gateToken>/../../admin",
                "GET /d/<gateToken>/assets/../../../etc/passwd",
                "GET /d/<gateToken>%2e%2e (single-encoded, reachable)",
                "GET /d/<gateToken>%2f%2e%2e%2f (doubly-encoded, zone-edge-blocked)"
              ]
            },
            "end_state": {
              "must_observe": [
                "the four reachable hostile paths each return `200` or `404`, `text/html`, never authenticated content",
                "the doubly-encoded-slash request returns HTTP `400` from Cloudflare's own edge page, asserted explicitly and labeled as a named exception"
              ],
              "must_not_observe": [
                "a `302` to `/sign-in` on any path",
                "a `500` on any path",
                "the doubly-encoded-slash case silently omitted from the spec's assertions",
                "an empty response body on any path, or a 0 status from a request that never left the client"
              ]
            }
          }
        ],
        "id": "EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception"
      },
      "maps_to_ac": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The live-zone token-matrix sweep exits 0 and reports 1 passed against the real production hostname post-cutover.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep \"EDGE-008/the-two-outcome-contract-holds-on-the-live-zone\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The reachable-surface holdout sweep exits 0, including the explicit named-exception assertion on the doubly-encoded-slash shape.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep \"EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "The governed surface policy passes on this spec.",
      "maps_to_ac": "AC-1",
      "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --policy .spec/e2e-policy/surface.json --governed"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "The RED proof exists: the identical run_cmd against the pre-cutover zone fails because the incumbent's malformed-case handling differs and no x-holocron-cache attribution exists.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep \"EDGE-008/the-two-outcome-contract-holds-on-the-live-zone\""
    }
  ]
}
-->

## Amendments (FIX-GATE06-4, 2026-09-14 — live-zone locked flows)

FIX-GATE06-4 superseded this task's `token-matrix-live.spec.ts` with exactly three sanctioned changes,
zero assertion changes, so this task's two live flows became their own locked, RED-capturable flows
(GATE06-AMEND D1/D5):

1. The first test's title changed from `UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third`
   to `EDGE-008/the-two-outcome-contract-holds-on-the-live-zone` — this task's file no longer carries
   the local flow's id even as a title; READ06-002's `token-path-outcomes.spec.ts` remains the flow's
   sole owner.
2. `LIVE_ORIGIN` became env-driven: `process.env.GATE06_LIVE_ORIGIN?.trim() || "https://docs.holocrnlib.com"`.
   The mandated single-line form is 93 characters; the repo's 80-column biome formatter (a pre-commit
   gate, never bypassed) wraps it into a two-line `const` statement — the expression is byte-identical
   in meaning, and `git diff` still shows only this statement plus the two changes below.
3. `rawGetLive`'s raw-socket target changed from the hardcoded `host: "docs.holocrnlib.com"` to
   `new URL(LIVE_ORIGIN).host`, closing the R2 gap where the security-holdout sweep ignored the env
   override entirely. Verified by this task's AC-2 RED: `GATE06_LIVE_ORIGIN=https://origin-docs.holocrnlib.com`
   now changes real raw-socket requests and fails on the real 403 (`answers 200, 404 or 308 (got 403)`),
   while AC-1's RED uses `GATE06_LIVE_ORIGIN=https://holocron-web.justin-d51.workers.dev` and fails on
   every case classifying `neither`, and the new READ06-CANON flow
   (`canonical-origin-live.spec.ts`, gate step 23) fails its FIRST assertion on a real absence
   (`exactly 1 canonical element (status 404 …)` received `0`). Green evidence: 3/3 flows PASS via
   `run_flow.py --expect green` (artifact_fresh, surface_ok, coldboot_ok, red_proof_ok), TC-ZERO `0`
   on both spec files against the committed `tools/tc-zero.ere` pattern.

### Re-point (FIX-EDGE-008-1, 2026-09-14)

Re-pointed this file's AC-1 TEST_FUNCTION and every verify command that greps a title inside
`token-matrix-live.spec.ts` (How-to-verify AC-1, AC-1 VERIFY, TC-1/TC-4, the live two-outcome
verification gate, and their REQUIREMENT-CONTRACT copies) at
`EDGE-008/the-two-outcome-contract-holds-on-the-live-zone` (change 1 above), per the FIX-GATE06-4
handoff scope_impact item 1 — as written they matched zero tests. READ06-002's local
`token-path-outcomes.spec.ts` still owns the old title; those references are untouched.
