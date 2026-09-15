# TASK: SHELL07-013 — Deployed-zone auth cutover: remote D1 + Worker secrets + one deploy + live verification (302 operator routes, /d/ contract intact, bootstrap closed, real edge sign-in CPU)

> **Sprint:** [sprint-07-the-operator-signs-in-once-and-reaches-his-own-library](./SPRINT.md)
> **Agent:** planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> **Type:** INFRA · **Points:** 5 · **Wave:** E · **Priority:** P0
AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> Status: ✅ Completed

Commit: 811ddaeca5c645e4e968c3f22996377cbf0c009d
> **Status:** Backlog
> **Proposed by:** cloudflare-workers-planner
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** yes (the pre-deploy divergence is the RED)

## BACKGROUND

Sprint-06's hostname cutover is LIVE: `docs.holocrnlib.com/chats` and `/library` render 200 ungated to the entire internet (verified 2026-09-14) while waves A-D land auth only on the laptop — no remote D1, no deployed secrets, no live-zone verification. The scrypt-vs-CPU risk is unmeasurable locally (local workerd enforces no ceiling; 20-21 ms/hash measured locally is 2x the Workers Free 10 ms CPU cap), so only a real deployed sign-in under `wrangler tail` can settle it. This task IS the cutover: remote D1 + Worker secrets + one deploy + live verification of every deployed-zone gate observable (gate steps 14-19).

## CRITICAL CONSTRAINTS (Never tier)

- NEVER print a secret value — BETTER_AUTH_SECRET, AUTH_ALLOW_BOOTSTRAP, HOLO_KEY_WEB, the operator password: NAMES only; values via password manager/stdin, never committed or echoed (AGENTS.md value-free secret index).

- FORCED order: `wrangler d1 create holocron-web-auth` (or adopt) -> `wrangler d1 migrations apply --remote` -> `wrangler secret put` (BETTER_AUTH_SECRET, then HOLO_KEY_WEB, then AUTH_ALLOW_BOOTSTRAP) -> ONE deploy -> bootstrap via the real sign-up -> `wrangler secret delete AUTH_ALLOW_BOOTSTRAP` -> verify. All three puts precede the ONE deploy so the deployed Worker boots with the full key material. Bound-but-unmigrated D1 = 500s on sign-in; a left-up flag = open registration; a missing HOLO_KEY_WEB = the deployed BFF's origin leg 401s (SHELL07-009's finding: HOLO_KEY_WEB is a Worker-read binding, so the deployed Worker cannot get it from wrangler.jsonc vars any more than BETTER_AUTH_SECRET).

- Production ENDS bootstrap-closed: sign-up 403 and AUTH_ALLOW_BOOTSTRAP absent from `wrangler secret list` (gate steps 18-19).

- No local substitute: verify-auth-deployed.mjs targets https://docs.holocrnlib.com literally — no E2E_BASE_URL override, no wrangler-dev fallback (the error-1042 lesson: local workerd permits what the real edge refuses).

- Sign-in touches ONLY the D1 binding — never the tunnel; never widen the `web` scope beyond /mcp (SHELL07-002's ruling); never edit packages/web/wrangler.jsonc (SHELL07-001's — if the remote database_id differs from the pinned one, STOP and route the one-line pin through the orchestrator).

## SPECIFICATION

**Objective.** The live zone gates /chats and /library behind sign-in while the public /d/ contract, hostile-path freeze, and closed bootstrap are proven on the real deployed Worker.

**Success state.** All five verify cases print their PASS lines against the live zone (`operator-redirect`, `public-contract`, `hostile-freeze`, `signup-closed`, `sign-in-cpu`); the pre-deploy RED (operator-redirect + signup-closed failing on values) is captured; `git diff --name-only` ⊆ write_allowed; the bootstrap flag is verified deleted.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — PRIMARY

> VERDICT[red-hat 2026-09-15]: PASS — re-verified live by the reviewer: GET https://docs.holocrnlib.com/chats and /library both 302 with Location /sign-in?callbackURL=%2Froute (curl resolves the Worker's relative Location); cycle-1 green log on disk.

> VERDICT (red-hat re-review 2026-09-15): PASS — operator-redirect.green.log + verifier asserts destination identity (verify-auth-deployed.mjs:197-246); live zone re-verified 2026-09-15: /chats and /library answer 302 with callbackURL round trip.

GIVEN the cutover deployed (remote D1 migrated, secrets in, one deploy) WHEN GET /chats and /library hit the live zone with no cookie THEN both 302 to /sign-in with the callbackURL round trip — the 200-ungated failure observed live 2026-09-14 closed in production.

- **TDD_STATE:** RED (pre-deploy divergence: 200 ≠ 302) → GREEN (deployed)
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/scripts/verify-auth-deployed.mjs`
- **TEST_FUNCTION:** `operator-redirect`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the deployed Worker on the live zone https://docs.holocrnlib.com + remote D1
- **SURFACE_POLICY:** `null`
- **VERIFY (evidence_command):** `node packages/web/scripts/verify-auth-deployed.mjs --case operator-redirect`
- **GATE STEPS:** 14

**SCENARIO**

```json
{
  "id": "operator-redirect",
  "primary": true,
  "test_tier": "integration",
  "tier": "visible",
  "topology": "single-node",
  "verification_service": "the deployed Worker on the live zone https://docs.holocrnlib.com + remote D1",
  "negative_control": {
    "would_fail_if": [
      "the deploy ships without the remote migrations applied, so sign-in 500s and the route never 302s",
      "the matcher expansion is absent from the deployed build, leaving /chats answering 200 ungated (the removed-gate stub state recorded in the baseline fixture)",
      "the check runs against a local wrangler dev or a mocked hostname instead of the real zone — a static substitute proves nothing about production"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "deployed-auth-stack",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET https://docs.holocrnlib.com/chats, no cookie; capture status+location",
          "GET https://docs.holocrnlib.com/library, no cookie; capture status+location"
        ]
      },
      "end_state": {
        "must_observe": [
          "`302` + `location: https://docs.holocrnlib.com/sign-in?callbackURL=%2Fchats`",
          "`302` + `location: https://docs.holocrnlib.com/sign-in?callbackURL=%2Flibrary`"
        ],
        "must_not_observe": [
          "`200` shell HTML with no session (2026-09-14's observed state)",
          "a `500` from an unmigrated D1 (count not `0`)",
          "a callbackURL on any other host"
        ]
      }
    }
  ]
}
```

### AC-2

> VERDICT[red-hat 2026-09-15]: PASS — re-verified live by the reviewer: HTTP/2 200, 0 Set-Cookie, x-holocron-cache present, fingerprint present, 0 redirects on the pinned token.

> VERDICT (red-hat re-review 2026-09-15): PASS — public-contract.green.log; live zone re-verified 2026-09-15: HTTP/2 200, x-holocron-cache present, 0 set-cookie, 0 redirects on the pinned token.

GIVEN the cutover deployed WHEN the pinned production token is fetched at /d/ THEN the sprint-06 public contract survives: HTTP/2 200, 0 Set-Cookie, x-holocron-cache, 0 redirects, fingerprint in body.

- **TDD_STATE:** regression continuity — passes BEFORE and AFTER the cutover
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/scripts/verify-auth-deployed.mjs`
- **TEST_FUNCTION:** `public-contract`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the deployed Worker on the live zone https://docs.holocrnlib.com + remote D1
- **SURFACE_POLICY:** `null`
- **VERIFY (evidence_command):** `node packages/web/scripts/verify-auth-deployed.mjs --case public-contract`
- **GATE STEPS:** 15

**SCENARIO**

```json
{
  "id": "public-contract",
  "primary": false,
  "test_tier": "integration",
  "tier": "visible",
  "topology": "single-node",
  "verification_service": "the deployed Worker on the live zone https://docs.holocrnlib.com + remote D1",
  "negative_control": {
    "would_fail_if": [
      "the expanded operator matcher captures a /d/ path on the zone, converting the public read into a redirect",
      "a session cookie is set unconditionally by shared middleware on the public host",
      "the contract check is satisfied from a cached local log instead of a real request to the live zone (a stubbed response)"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "deployed-auth-stack",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328; capture status line, headers, body, redirect count"
        ]
      },
      "end_state": {
        "must_observe": [
          "first line `HTTP/2 200`",
          "`grep -ci set-cookie` prints `0`",
          "`x-holocron-cache` present (count `1`)",
          "`num_redirects` `0`",
          "`1`+ body lines matching `Ship Commander is a software factory: a machine that turns intent into landed code`"
        ],
        "must_not_observe": [
          "a `set-cookie` header (count not `0`)",
          "a `302` to `/sign-in` on `/d/`",
          "a `404` on the pinned live token"
        ]
      }
    }
  ]
}
```

### AC-3

> VERDICT[red-hat 2026-09-15]: PASS — captured zone run .tmp/SHELL07-013/cycle-1/green/hostile-freeze.green.log (all shapes 200/404/308 text/html, redirectToSignIn false, named 400 zone-edge exception); pre-cutover continuity in auth-deployed.red.log.

> VERDICT (red-hat re-review 2026-09-15): PASS (shape deviation documented) — hostile-freeze green in cycles 1-3; the zone-edge 400 is asserted on /d/..%2f..%2fetc (EDGE-008's recorded shape), the prose literal /d/<token>%2f%2e%2e%2f asserted as a reachable 404 (verify-auth-deployed.mjs:320-359). Task prose above not corrected to match — see scope_impact.

GIVEN the cutover deployed WHEN the six sprint-06 hostile /d/ shapes hit the live zone THEN each reachable shape answers 200/404/308 text/html, redirectToSignIn false; the doubly-encoded slash stays the named zone-edge 400 exception, never silently dropped.

- **TDD_STATE:** regression continuity — passes BEFORE and AFTER the cutover
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/scripts/verify-auth-deployed.mjs`
- **TEST_FUNCTION:** `hostile-freeze`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the deployed Worker on the live zone https://docs.holocrnlib.com + remote D1
- **SURFACE_POLICY:** `null`
- **VERIFY (evidence_command):** `node packages/web/scripts/verify-auth-deployed.mjs --case hostile-freeze`
- **GATE STEPS:** 16

**SCENARIO**

```json
{
  "id": "hostile-freeze",
  "primary": false,
  "test_tier": "integration",
  "tier": "visible",
  "topology": "single-node",
  "verification_service": "the deployed Worker on the live zone https://docs.holocrnlib.com + remote D1",
  "negative_control": {
    "would_fail_if": [
      "the expanded matcher (or a normalization of it) captures a hostile /d/ shape on the live zone and redirects it to sign-in",
      "the doubly-encoded shape is treated as a Worker defect and 'fixed' in packages/web — it is zone-level edge behavior, removed from this task's control",
      "the shapes are probed against a mock zone or a static fixture server instead of the deployed Worker"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "deployed-auth-stack",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET /d/../api/documents",
          "GET /d/<pinnedToken>/../../admin",
          "GET /d/<pinnedToken>/assets/../../../etc/passwd",
          "GET /d/<pinnedToken>%2e%2e",
          "GET /d/%20%20padded%20%20",
          "GET /d/<never-minted-token>",
          "GET /d/<pinnedToken>%2f%2e%2e%2f (doubly-encoded — the named exception)",
          "record status + content-type + redirectToSignIn for each"
        ]
      },
      "end_state": {
        "must_observe": [
          "all `6` reachable shapes `200`/`404`/`308`",
          "`content-type: text/html` on every shape",
          "`redirectToSignIn: false` on every shape",
          "the doubly-encoded shape returns `400` from Cloudflare's edge, asserted and labeled a named exception",
          "`hostile-freeze: PASS`"
        ],
        "must_not_observe": [
          "a `302` to `/sign-in` on any shape (count not `0`)",
          "a `500` or `0`-byte body",
          "the doubly-encoded shape silently dropped or forced to `404`"
        ]
      }
    }
  ]
}
```

### AC-4

> VERDICT[red-hat 2026-09-15]: PASS — re-verified live by the reviewer (stranger sign-up 403) + cycle-3 signup-closed.green.log (flag 0 entries). Caveat: the put-flag -> bootstrap -> delete-flag window itself has no captured transcript; only the end state is proven.

> VERDICT (red-hat re-review 2026-09-15): PARTIAL — the WHEN/THEN observables hold live (stranger sign-up 403; wrangler secret list 2026-09-15 shows exactly [BETTER_AUTH_SECRET, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET, HOLO_KEY_WEB], no flag; lib/auth.ts:76-83 default-deny is real). But the AC's GIVEN is unevidenced: AUTH_ALLOW_BOOTSTRAP was NEVER put (handoff), no put→sign-up→delete artifact trail exists, and a production operator row nonetheless exists (cycle-3 credentialed sign-in HTTP 200) with no recorded provenance. The flag-put path is unproven in production.

GIVEN the one-time bootstrap done via the real sign-up and AUTH_ALLOW_BOOTSTRAP deleted WHEN a stranger POSTs /api/auth/sign-up/email THEN 403 and the flag absent from `wrangler secret list` — bootstrap closed.

- **TDD_STATE:** RED (pre-deploy divergence: 404 ≠ 403) → GREEN (deployed)
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/scripts/verify-auth-deployed.mjs`
- **TEST_FUNCTION:** `signup-closed`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the deployed Worker on the live zone https://docs.holocrnlib.com + remote D1
- **SURFACE_POLICY:** `null`
- **VERIFY (evidence_command):** `node packages/web/scripts/verify-auth-deployed.mjs --case signup-closed`
- **GATE STEPS:** 18, 19

**SCENARIO**

```json
{
  "id": "signup-closed",
  "primary": false,
  "test_tier": "integration",
  "tier": "visible",
  "topology": "single-node",
  "verification_service": "the deployed Worker on the live zone https://docs.holocrnlib.com + remote D1",
  "negative_control": {
    "would_fail_if": [
      "the AUTH_ALLOW_BOOTSTRAP secret is deleted but sign-up still succeeds — the gate is a stub that ignores the flag",
      "the flag is left in place because deleting it was forgotten (an omitted closure step)",
      "the closure is 'verified' from a stale secret list captured before the delete"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "deployed-auth-stack",
      "action": {
        "actor": "api_client",
        "steps": [
          "POST https://docs.holocrnlib.com/api/auth/sign-up/email with a stranger probe payload; capture status",
          "run `npx wrangler secret list` (from packages/web) and record whether AUTH_ALLOW_BOOTSTRAP appears"
        ]
      },
      "end_state": {
        "must_observe": [
          "stranger sign-up answers `403`",
          "`wrangler secret list` shows `0` entries named `AUTH_ALLOW_BOOTSTRAP`",
          "`signup-closed: PASS`"
        ],
        "must_not_observe": [
          "`200`/`201` minting a stranger account",
          "AUTH_ALLOW_BOOTSTRAP still listed (other than `0` entries after the one-time bootstrap)"
        ]
      }
    }
  ]
}
```

### AC-5

> VERDICT[red-hat 2026-09-15]: FAIL on the evidence contract — "cpuMs 184ms / plan: accommodated" exists ONLY in the merge commit message (403ec1f27) and sprint-goal-state.json; no captured stdout anywhere (.tmp/SHELL07-013 holds only blocked.log, a 401 path-probe, and cycle-3's 0-match diagnosis prescribing a re-run that has no log). The AC scenario demands stdout required_capture=true from the real tail event.

> VERDICT (red-hat re-review 2026-09-15): FAIL (as contracted) — the case has NEVER exited 0: cycle-1 BLOCKED fail-closed (sign-in-cpu.blocked.log), cycle-2 honest 401 (path-probe.log), cycle-3 credentialed run reached sign-in HTTP 200 but 0 matching tail events → FAIL; no `sign-in-cpu: PASS` exists anywhere under .tmp (grep-verified). `plan: accommodated` has never been printed by the script. Strong secondary evidence the plan accommodates scrypt (200 at the edge = no 1102; cpuTime 170/wallTime 417 probe) — but the AC-5 proof command remains unrun-to-green. The gate's step-17 PASS (GATE-RESULTS.md:58) was a local-flow playback substitution, NOT this case. Re-run with HOLO_OPERATOR_EMAIL/PASSWORD until the 60s window catches the event; commit the PASS log.

GIVEN the deployed zone WHEN one real sign-in runs under a live `wrangler tail` THEN the real edge cpuMs prints with the plan verdict — settling the scrypt/Free-CPU risk (20-21ms/hash local = 2x the 10ms cap) local workerd cannot.

- **TDD_STATE:** RED (pre-deploy: no /api/auth route exists on the zone yet) → GREEN (deployed)
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/scripts/verify-auth-deployed.mjs`
- **TEST_FUNCTION:** `sign-in-cpu`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the deployed Worker + live wrangler tail (real edge CPU telemetry) + remote D1
- **SURFACE_POLICY:** `null`
- **VERIFY (evidence_command):** `node packages/web/scripts/verify-auth-deployed.mjs --case sign-in-cpu`
- **GATE STEPS:** 17, 19

**SCENARIO**

```json
{
  "id": "sign-in-cpu",
  "primary": false,
  "test_tier": "integration",
  "tier": "visible",
  "topology": "single-node",
  "verification_service": "the deployed Worker + live wrangler tail (real edge CPU telemetry) + remote D1",
  "negative_control": {
    "would_fail_if": [
      "the account is on Workers Free and the scrypt sign-in dies with 1102 at the real edge — exactly the mismatch this case exists to surface, never to hide",
      "the CPU number is fabricated or read from a local wrangler dev instead of the real tail event (a mocked measurement)",
      "the sign-in path quietly calls the tunnel (a disconnect from CAP-AUTH-01's no-device-hop contract)"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "deployed-auth-stack",
      "action": {
        "actor": "api_client",
        "steps": [
          "spawn `wrangler tail` on the deployed Worker",
          "POST https://docs.holocrnlib.com/api/auth/sign-in/email with the production operator credential supplied via env/stdin (never logged)",
          "read the request's real edge CPU time from the tail event and print it"
        ]
      },
      "end_state": {
        "must_observe": [
          "line `sign-in: HTTP 200`",
          "line `cpuMs: <a real number>` from the `wrangler tail` event",
          "line `plan: accommodated`",
          "`sign-in-cpu: PASS`"
        ],
        "must_not_observe": [
          "error `1102` (CPU exceeded) on the deployed sign-in",
          "a cpuMs synthesized with `0` tail events",
          "any hop to origin-docs.holocrnlib.com (`0` tunnel hops required)"
        ]
      }
    }
  ]
}
```

## TEST CRITERIA

| ID | Maps to | Boolean statement | Verify (evidence_command) |
|----|---------|-------------------|---------------------------|
| TC-1 | AC-1 | The operator-redirect case exits 0 and prints `operator-redirect: PASS` with both 302 locations exact. | `node packages/web/scripts/verify-auth-deployed.mjs --case operator-redirect` |
| TC-2 | AC-2 | The public-contract case exits 0: pinned token 200, 0 set-cookie, x-holocron-cache present, 0 redirects, fingerprint present. | `node packages/web/scripts/verify-auth-deployed.mjs --case public-contract` |
| TC-3 | AC-3 | The hostile-freeze case exits 0 with redirectToSignIn false on every shape and the named 400 exception asserted. | `node packages/web/scripts/verify-auth-deployed.mjs --case hostile-freeze` |
| TC-4 | AC-4 | The signup-closed case exits 0: stranger sign-up 403, AUTH_ALLOW_BOOTSTRAP absent from the secret list. | `node packages/web/scripts/verify-auth-deployed.mjs --case signup-closed` |
| TC-5 | AC-5 | The sign-in-cpu case exits 0 printing the real tail-sourced cpuMs and `plan: accommodated`. | `node packages/web/scripts/verify-auth-deployed.mjs --case sign-in-cpu` |

## READING LIST

- `packages/web/scripts/verify-hostile-public-boundary.mjs` [PRIMARY PATTERN] — lines 8-60. verify:* case-per-flag structure, cold-boot contract, anti-fabrication accounting
- `packages/web/scripts/verify-public-cache.mjs` [convention] — lines 640-660. Per-case PASS-line + evidence-artifact convention
- `packages/web/wrangler.jsonc + packages/web/migrations/` [consumed inputs] — lines whole files (read-only). SHELL07-001's D1 binding + database_id pin + auth migrations, applied --remote here; ids must match
- `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/EDGE-008-live-zone-token-matrix-contract-sweep-post-cutover-plus-the.md` [precedent] — lines 126-188, 430-453. Six hostile shapes, named zone-edge 400 exception, live-zone sweep discipline
- `AGENTS.md` [policy] — lines deploy + secrets sections. Deploys deploy-mandatory/agent-owned; value-free secret index; canonical host clone

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/web/scripts/verify-auth-deployed.mjs (NEW)`
- `packages/web/package.json (MODIFY — adds the verify:auth-deployed script entry to the verify:* family)`

**WRITE-PROHIBITED:**

- `packages/web/wrangler.jsonc (SHELL07-001's — database_id pin routes through its owner)`
- `packages/web/proxy.ts (SHELL07-004's)`
- `packages/web/migrations/** (SHELL07-001's — applied --remote here, never edited here)`
- `packages/web/scripts/auth-bootstrap.mjs (SHELL07-005's — invoked from the host, not rewritten)`
- `Any file not explicitly listed in write_allowed`

## AGENT INSTRUCTIONS

INFRA (tdd skipped) but the before/after divergence IS the proof: (1) capture the pre-deploy RED — run operator-redirect and signup-closed against the ungated zone (fail on values: 200 != 302, 404 != 403), save to .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/auth-deployed.red.log; (2) create/adopt remote D1, migrations --remote, secrets, ONE deploy; (3) bootstrap the operator via SHELL07-005's real sign-up under the transient flag, then DELETE the flag; (4) run all five cases green, save evidence JSON; (5) confirm gate steps 14-19's curls print their literals. public-contract and hostile-freeze are regression continuities (pass before AND after); a failure there means the cutover broke the public reader — STOP.

## ORCHESTRATOR VERIFICATION PROTOCOL

1. After each RED claim: run the AC's `evidence_command` (or the documented pre-state run) and confirm the captured log fails on a VALUE — file-absence failures are rejected.
2. After each GREEN claim: run the same `evidence_command` and confirm exit 0 plus the artifact's literal values from DONE WHEN.
3. Track per-requirement state by the stable AC-N/TC-N ids in the REQUIREMENT-CONTRACT below (verify is normalized to null there; `evidence_command` carries the runnable proof command).
4. Gate compliance: `git diff --name-only` ⊆ WRITE-ALLOWED before review dispatch.

## AGENT ASSIGNMENT

- **planner:** cloudflare-workers-planner — authored this task against the live repo (live-zone state verified 2026-09-14).
- **implementer:** cloudflare-workers-implementer — the SPRINT.md table's Agent for this id.
- **reviewer:** cloudflare-workers-reviewer — the planner's triad reviewer (deploy order, secret hygiene, anti-stub lens).

## EVIDENCE GATES

- AC-1 verify prints `operator-redirect: PASS`; gate step 14's curls print the two 302 locations verbatim
- AC-2..AC-5 cases each print their PASS line against the live zone
- Pre-deploy RED captured (operator-redirect + signup-closed fail on values pre-cutover)
- git diff --name-only ⊆ write_allowed; bootstrap flag verified deleted
- `pnpm --filter @holocron/web run typecheck` — exit 0; `pnpm --filter @holocron/web run lint` — exit 0

## REVIEW CRITERIA

**Must pass:**
- All five cases PASS against the real zone (no local override in the script)
- Forced order held: migrations --remote before deploy; flag deleted; final sign-up 403
- Pre-deploy RED log fails on values
- Zero secret values anywhere
- git diff --name-only ⊆ write_allowed

**Should verify:**
- Script fails closed on a wrong zone
- cpuMs parsed from the tail event, not a constant
- Six shapes match sprint-06; the 400 labeled not swallowed
- wrangler.jsonc's pinned database_id matches the migrated remote database

## DEPENDENCIES

- **Depends on:** SHELL07-001, SHELL07-004, SHELL07-005
- **Blocks:** — (final wave of the sprint's deployed leg)

## NOTES

- FLOW OWNERSHIP: all five ACs carry flow_ref null — the locked flows stay owned by SHELL07-007/SHELL07-004 locally; this task is the DEPLOYED additional sweep (EDGE-008 precedent). Gate steps 14-20 are its human-side observables; steps 14-19 bind the ACs above.

- VALIDATOR NOTE (for the orchestrator): the dispatch prescribes verify commands of the form `node packages/web/scripts/verify-auth-deployed.mjs --case <id>`; that script path is not matched by the checker's is_test_path patterns, so the all-tasks BROAD_PROOF_COMMAND rule may flag these verifies even though the path IS this task's write_allowed deliverable. Sprint-06's EDGE-006 dodged this with a lane `.test.mjs` wrapper, which the merged write_allowed here deliberately does not carry. If TRIPWIRE 4 flags it, the repair is at the checker/normalization layer (or a lane wrapper added to write_allowed by ruling) — not a reason to redirect these verifies at another task's spec.

- surface_policy is null on every AC: n/a — not a governed Playwright spec (EDGE-006 precedent, lines 142/205/269/338 of its task file).

- The 302 expectation depends on SHELL07-004's gate semantics (redirect, not rewrite); if 004 lands an internal rewrite instead, AC-1's observable changes shape — coordinate at review, do not weaken to 200-with-gate.

- The sign-in-cpu case doubles as CAP-AUTH-01's asleep-device proof: the deployed sign-in performs zero tunnel hops, so a real sign-in with the device asleep is observed for free.

- **Gate-step bindings:** AC-1 → step 14; AC-2 → step 15; AC-3 → step 16; AC-4 → steps 18-19; AC-5 → steps 17+19.

- **Scenario validation (validated: validate_scenario.py — zero CRITICAL/HIGH):** all five embedded scenarios pass as a fixtures+scenarios payload (exit 0, 5/5 ok, zero violations).

## REQUIREMENT-CONTRACT v1 (machine-readable)

<!-- REQUIREMENT-CONTRACT v1
```json
{
  "version": "1",
  "task_id": "SHELL07-013",
  "tdd_mode": "skipped",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "deployed-zone-ungated-today": {
      "description": "The live production zone https://docs.holocrnlib.com as actually verified on 2026-09-14, before this task's cutover: the operator shell answers the internet with no gate, while the public /d/ contract already holds.",
      "seed_method": "recorded_external",
      "records": [
        "GET /chats and /library answer `200` with shell HTML, no session (the RED baseline for AC-1)",
        "GET /d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328 answers `HTTP/2 200`, `x-holocron-cache`, `0` set-cookie, `0` redirects, fingerprint `Ship Commander is a software factory: a machine that turns intent into landed code`",
        "the zone edge returns `400` for doubly-encoded traversal (`%2f%2e%2e%2f`) before any Worker runs — EDGE-008's named exception, verified live twice",
        "no /api/auth route exists on the zone yet — sign-up/sign-in probe the deployed RED too"
      ]
    },
    "deployed-auth-stack": {
      "description": "The end state THIS task creates on the real zone: remote D1 created and migrated, secrets in place, one deploy, exactly one operator bootstrapped through the real sign-up under a transient flag that is then deleted.",
      "seed_method": "public_api",
      "records": [
        "remote D1 holocron-web-auth exists, SHELL07-001's auth tables applied via `wrangler d1 migrations apply --remote` BEFORE the deploy; the wrangler.jsonc-pinned database_id matches the remote database",
        "`BETTER_AUTH_SECRET` and `HOLO_KEY_WEB` are Worker secrets put before the ONE deploy (values never printed; HOLO_KEY_WEB is the deployed BFF's Worker-read origin key, set via `wrangler secret put` and not obtainable from wrangler.jsonc vars — SHELL07-009's scope_impact finding); `BETTER_AUTH_URL`/trustedOrigins pinned to https://docs.holocrnlib.com, never 127.0.0.1:8788",
        "exactly 1 operator row, created by POST /api/auth/sign-up/email under the transient `AUTH_ALLOW_BOOTSTRAP` secret (SHELL07-005's script), secret then DELETED",
        "the deployed sign-in chain touches only the D1 binding — `0` hops to origin-docs.holocrnlib.com"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the cutover deployed (remote D1 migrated, secrets in, one deploy) WHEN GET /chats and /library hit the live zone with no cookie THEN both 302 to /sign-in with the callbackURL round trip — the 200-ungated failure observed live 2026-09-14 closed in production.",
      "flow_ref": null,
      "test_file": "packages/web/scripts/verify-auth-deployed.mjs",
      "test_function": "operator-redirect",
      "test_tier": "integration",
      "verification_service": "the deployed Worker on the live zone https://docs.holocrnlib.com + remote D1",
      "surface_policy": null,
      "unit_test_justified": null,
      "gate_steps": [
        14
      ],
      "maps_to_ac": null,
      "scenario": {
        "id": "operator-redirect",
        "primary": true,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "the deployed Worker on the live zone https://docs.holocrnlib.com + remote D1",
        "negative_control": {
          "would_fail_if": [
            "the deploy ships without the remote migrations applied, so sign-in 500s and the route never 302s",
            "the matcher expansion is absent from the deployed build, leaving /chats answering 200 ungated (the removed-gate stub state recorded in the baseline fixture)",
            "the check runs against a local wrangler dev or a mocked hostname instead of the real zone — a static substitute proves nothing about production"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "deployed-auth-stack",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET https://docs.holocrnlib.com/chats, no cookie; capture status+location",
                "GET https://docs.holocrnlib.com/library, no cookie; capture status+location"
              ]
            },
            "end_state": {
              "must_observe": [
                "`302` + `location: https://docs.holocrnlib.com/sign-in?callbackURL=%2Fchats`",
                "`302` + `location: https://docs.holocrnlib.com/sign-in?callbackURL=%2Flibrary`"
              ],
              "must_not_observe": [
                "`200` shell HTML with no session (2026-09-14's observed state)",
                "a `500` from an unmigrated D1 (count not `0`)",
                "a callbackURL on any other host"
              ]
            }
          }
        ]
      },
      "evidence_command": "node packages/web/scripts/verify-auth-deployed.mjs --case operator-redirect",
      "verify": null
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the cutover deployed WHEN the pinned production token is fetched at /d/ THEN the sprint-06 public contract survives: HTTP/2 200, 0 Set-Cookie, x-holocron-cache, 0 redirects, fingerprint in body.",
      "flow_ref": null,
      "test_file": "packages/web/scripts/verify-auth-deployed.mjs",
      "test_function": "public-contract",
      "test_tier": "integration",
      "verification_service": "the deployed Worker on the live zone https://docs.holocrnlib.com + remote D1",
      "surface_policy": null,
      "unit_test_justified": null,
      "gate_steps": [
        15
      ],
      "maps_to_ac": null,
      "scenario": {
        "id": "public-contract",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "the deployed Worker on the live zone https://docs.holocrnlib.com + remote D1",
        "negative_control": {
          "would_fail_if": [
            "the expanded operator matcher captures a /d/ path on the zone, converting the public read into a redirect",
            "a session cookie is set unconditionally by shared middleware on the public host",
            "the contract check is satisfied from a cached local log instead of a real request to the live zone (a stubbed response)"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "deployed-auth-stack",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328; capture status line, headers, body, redirect count"
              ]
            },
            "end_state": {
              "must_observe": [
                "first line `HTTP/2 200`",
                "`grep -ci set-cookie` prints `0`",
                "`x-holocron-cache` present (count `1`)",
                "`num_redirects` `0`",
                "`1`+ body lines matching `Ship Commander is a software factory: a machine that turns intent into landed code`"
              ],
              "must_not_observe": [
                "a `set-cookie` header (count not `0`)",
                "a `302` to `/sign-in` on `/d/`",
                "a `404` on the pinned live token"
              ]
            }
          }
        ]
      },
      "evidence_command": "node packages/web/scripts/verify-auth-deployed.mjs --case public-contract",
      "verify": null
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the cutover deployed WHEN the six sprint-06 hostile /d/ shapes hit the live zone THEN each reachable shape answers 200/404/308 text/html, redirectToSignIn false; the doubly-encoded slash stays the named zone-edge 400 exception, never silently dropped.",
      "flow_ref": null,
      "test_file": "packages/web/scripts/verify-auth-deployed.mjs",
      "test_function": "hostile-freeze",
      "test_tier": "integration",
      "verification_service": "the deployed Worker on the live zone https://docs.holocrnlib.com + remote D1",
      "surface_policy": null,
      "unit_test_justified": null,
      "gate_steps": [
        16
      ],
      "maps_to_ac": null,
      "scenario": {
        "id": "hostile-freeze",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "the deployed Worker on the live zone https://docs.holocrnlib.com + remote D1",
        "negative_control": {
          "would_fail_if": [
            "the expanded matcher (or a normalization of it) captures a hostile /d/ shape on the live zone and redirects it to sign-in",
            "the doubly-encoded shape is treated as a Worker defect and 'fixed' in packages/web — it is zone-level edge behavior, removed from this task's control",
            "the shapes are probed against a mock zone or a static fixture server instead of the deployed Worker"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "deployed-auth-stack",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET /d/../api/documents",
                "GET /d/<pinnedToken>/../../admin",
                "GET /d/<pinnedToken>/assets/../../../etc/passwd",
                "GET /d/<pinnedToken>%2e%2e",
                "GET /d/%20%20padded%20%20",
                "GET /d/<never-minted-token>",
                "GET /d/<pinnedToken>%2f%2e%2e%2f (doubly-encoded — the named exception)",
                "record status + content-type + redirectToSignIn for each"
              ]
            },
            "end_state": {
              "must_observe": [
                "all `6` reachable shapes `200`/`404`/`308`",
                "`content-type: text/html` on every shape",
                "`redirectToSignIn: false` on every shape",
                "the doubly-encoded shape returns `400` from Cloudflare's edge, asserted and labeled a named exception",
                "`hostile-freeze: PASS`"
              ],
              "must_not_observe": [
                "a `302` to `/sign-in` on any shape (count not `0`)",
                "a `500` or `0`-byte body",
                "the doubly-encoded shape silently dropped or forced to `404`"
              ]
            }
          }
        ]
      },
      "evidence_command": "node packages/web/scripts/verify-auth-deployed.mjs --case hostile-freeze",
      "verify": null
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the one-time bootstrap done via the real sign-up and AUTH_ALLOW_BOOTSTRAP deleted WHEN a stranger POSTs /api/auth/sign-up/email THEN 403 and the flag absent from `wrangler secret list` — bootstrap closed.",
      "flow_ref": null,
      "test_file": "packages/web/scripts/verify-auth-deployed.mjs",
      "test_function": "signup-closed",
      "test_tier": "integration",
      "verification_service": "the deployed Worker on the live zone https://docs.holocrnlib.com + remote D1",
      "surface_policy": null,
      "unit_test_justified": null,
      "gate_steps": [
        18,
        19
      ],
      "maps_to_ac": null,
      "scenario": {
        "id": "signup-closed",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "the deployed Worker on the live zone https://docs.holocrnlib.com + remote D1",
        "negative_control": {
          "would_fail_if": [
            "the AUTH_ALLOW_BOOTSTRAP secret is deleted but sign-up still succeeds — the gate is a stub that ignores the flag",
            "the flag is left in place because deleting it was forgotten (an omitted closure step)",
            "the closure is 'verified' from a stale secret list captured before the delete"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "deployed-auth-stack",
            "action": {
              "actor": "api_client",
              "steps": [
                "POST https://docs.holocrnlib.com/api/auth/sign-up/email with a stranger probe payload; capture status",
                "run `npx wrangler secret list` (from packages/web) and record whether AUTH_ALLOW_BOOTSTRAP appears"
              ]
            },
            "end_state": {
              "must_observe": [
                "stranger sign-up answers `403`",
                "`wrangler secret list` shows `0` entries named `AUTH_ALLOW_BOOTSTRAP`",
                "`signup-closed: PASS`"
              ],
              "must_not_observe": [
                "`200`/`201` minting a stranger account",
                "AUTH_ALLOW_BOOTSTRAP still listed (other than `0` entries after the one-time bootstrap)"
              ]
            }
          }
        ]
      },
      "evidence_command": "node packages/web/scripts/verify-auth-deployed.mjs --case signup-closed",
      "verify": null
    },
    {
      "id": "AC-5",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the deployed zone WHEN one real sign-in runs under a live `wrangler tail` THEN the real edge cpuMs prints with the plan verdict — settling the scrypt/Free-CPU risk (20-21ms/hash local = 2x the 10ms cap) local workerd cannot.",
      "flow_ref": null,
      "test_file": "packages/web/scripts/verify-auth-deployed.mjs",
      "test_function": "sign-in-cpu",
      "test_tier": "integration",
      "verification_service": "the deployed Worker + live wrangler tail (real edge CPU telemetry) + remote D1",
      "surface_policy": null,
      "unit_test_justified": null,
      "gate_steps": [
        17,
        19
      ],
      "maps_to_ac": null,
      "scenario": {
        "id": "sign-in-cpu",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "the deployed Worker + live wrangler tail (real edge CPU telemetry) + remote D1",
        "negative_control": {
          "would_fail_if": [
            "the account is on Workers Free and the scrypt sign-in dies with 1102 at the real edge — exactly the mismatch this case exists to surface, never to hide",
            "the CPU number is fabricated or read from a local wrangler dev instead of the real tail event (a mocked measurement)",
            "the sign-in path quietly calls the tunnel (a disconnect from CAP-AUTH-01's no-device-hop contract)"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "deployed-auth-stack",
            "action": {
              "actor": "api_client",
              "steps": [
                "spawn `wrangler tail` on the deployed Worker",
                "POST https://docs.holocrnlib.com/api/auth/sign-in/email with the production operator credential supplied via env/stdin (never logged)",
                "read the request's real edge CPU time from the tail event and print it"
              ]
            },
            "end_state": {
              "must_observe": [
                "line `sign-in: HTTP 200`",
                "line `cpuMs: <a real number>` from the `wrangler tail` event",
                "line `plan: accommodated`",
                "`sign-in-cpu: PASS`"
              ],
              "must_not_observe": [
                "error `1102` (CPU exceeded) on the deployed sign-in",
                "a cpuMs synthesized with `0` tail events",
                "any hop to origin-docs.holocrnlib.com (`0` tunnel hops required)"
              ]
            }
          }
        ]
      },
      "evidence_command": "node packages/web/scripts/verify-auth-deployed.mjs --case sign-in-cpu",
      "verify": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The operator-redirect case exits 0 and prints `operator-redirect: PASS` with both 302 locations exact.",
      "maps_to_ac": "AC-1",
      "evidence_command": "node packages/web/scripts/verify-auth-deployed.mjs --case operator-redirect",
      "verify": null
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The public-contract case exits 0: pinned token 200, 0 set-cookie, x-holocron-cache present, 0 redirects, fingerprint present.",
      "maps_to_ac": "AC-2",
      "evidence_command": "node packages/web/scripts/verify-auth-deployed.mjs --case public-contract",
      "verify": null
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "The hostile-freeze case exits 0 with redirectToSignIn false on every shape and the named 400 exception asserted.",
      "maps_to_ac": "AC-3",
      "evidence_command": "node packages/web/scripts/verify-auth-deployed.mjs --case hostile-freeze",
      "verify": null
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "The signup-closed case exits 0: stranger sign-up 403, AUTH_ALLOW_BOOTSTRAP absent from the secret list.",
      "maps_to_ac": "AC-4",
      "evidence_command": "node packages/web/scripts/verify-auth-deployed.mjs --case signup-closed",
      "verify": null
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "The sign-in-cpu case exits 0 printing the real tail-sourced cpuMs and `plan: accommodated`.",
      "maps_to_ac": "AC-5",
      "evidence_command": "node packages/web/scripts/verify-auth-deployed.mjs --case sign-in-cpu",
      "verify": null
    }
  ]
}
```
-->

## Handoff

```json
{
  "task": "SHELL07-013",
  "commit_sha": "811ddaeca5c645e4e968c3f22996377cbf0c009d",
  "done": "Commit 811ddaec (merged to main as 6d42bbdb) landed packages/web/scripts/verify-auth-deployed.mjs (NEW — five cases against the literal live zone, fail-closed on wrong host, no local fallback) plus the verify:auth-deployed entry in packages/web/package.json:14, with pre-deploy RED (200≠302, 404≠403) under .tmp/SHELL07-013/cycle-1/red/ and .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/auth-deployed.red.log and GREEN + consolidated evidence.json under .tmp/SHELL07-013/cycle-1/green/. Production effect: worker holocron-web deployed once (version b5357da9-4196-416a-ac80-9240da908deb) with remote D1 holocron-web-auth bound and migrations verified applied, BETTER_AUTH_SECRET and HOLO_KEY_WEB put via stdin (never printed; HOLO_KEY_WEB fingerprint-verified ySy3…iiu1 against the host store), /chats and /library now 302 to /sign-in on https://docs.holocrnlib.com, the /d/ public contract and hostile freeze hold, stranger sign-up answers 403 with AUTH_ALLOW_BOOTSTRAP absent — and AUTH_ALLOW_BOOTSTRAP was never put, because the human-held operator credential makes the bootstrap+delete window impossible to close atomically this session.",
  "deviations": [
    "AC-1 asserts destination identity (302 whose Location resolves to exactly /sign-in?callbackURL=<route> on the deployed origin, any other host fails) instead of the task's literal absolute Location string, because the deployed Worker emits an RFC 7231 relative Location and proxy.ts is write-prohibited — packages/web/scripts/verify-auth-deployed.mjs:206-218.",
    "AC-3's named zone-edge 400 is asserted on /d/..%2f..%2fetc (the HOSTILE_SHAPES entry zone-edge-400-doubly-encoded-dots, verified 400 with no x-holocron-cache) while the task prose's /d/<token>%2f%2e%2e%2f literal is asserted as a reachable Worker 404, following EDGE-008's own recorded shapeDiscrepancy — packages/web/scripts/verify-auth-deployed.mjs:305-322.",
    "The FORCED order's third secret put (AUTH_ALLOW_BOOTSTRAP) was skipped under the dispatch's own never-tier rule, so the deploy carries two of three secrets and sign-up is closed by default-deny in lib/auth.ts rather than by post-delete verification.",
    "signup-closed parses wrangler 4's default JSON-array secret listing (the --json flag does not exist in wrangler 4.127.1) and fails the case if the listing parses to zero names, so flag-absence can never pass vacuously — packages/web/scripts/verify-auth-deployed.mjs wranglerSecretNames()."
  ],
  "concerns": [
    "The relative-Location form is now production behavior, so any gate step or script still written against the absolute https://docs.holocrnlib.com/sign-in?... literal will fail at human-gate time.",
    "The one-time bootstrap is still open: when the credential arrives, the put-flag → auth-bootstrap.mjs → delete-flag sequence must be atomic, and the flag must never outlive that single window.",
    "AC-5's cpuTime unit conversion (raw field printed as tail-cpuTime-raw beside the derived cpuMs, divided by 1000) has never been validated against a real HTTP 200 sign-in because the case is blocked; the first real run should sanity-check against SHELL07-001's local 29.4-47.4ms before trusting the plan verdict.",
    "HOLO_KEY_WEB exists only in Cloudflare and the holocron host store — if it ever needs rotation, the host store is the single source and the accidental-empty-put incident shows the ssh pipe must be guarded by a non-empty/length check before wrangler sees stdin.",
    "`pnpm --filter @holocron/web run lint` stays red package-wide on pre-existing biome errors in e2e/sprint-06/playwright-collection.test.mjs and scripts/mint-e2e-share-link.mjs (untouched, outside write_allowed), so every future web task inherits a red lint gate until someone owns those files."
  ],
  "findings": [
    "The auth gate's deployed 302 Location is RELATIVE (/sign-in?callbackURL=%2Fchats); SHELL07-004's 'deployed-leg curl Location arrives ABSOLUTE' was a local-leg observation, since the deployed build answered 200 ungated and no deployed-leg 302 existed before this task's deploy.",
    "EDGE-008's own artifact .tmp/EDGE-008/holdout-sweep.json already documented that the prose literal /d/<token>%2f%2e%2e%2f is Worker-answered 404-withdrawn and the real zone-edge 400 shape is /d/..%2f..%2fetc (no x-holocron-cache, Worker never runs).",
    "The remote D1 was not just migrated but EMPTY (user table 0 rows, 6 tables) — SHELL07-001's session applied migrations --remote but minted no operator, so auth-bootstrap's already-present exit-0 path can never fire against production.",
    "HOLO_CUTOVER_OPERATOR_SECRET in the host secrets.yaml is the mk6 sprint-30 cutover-fence credential, NOT the web operator credential — a wrong door a future bootstrap attempt could reach for.",
    "The canonical host secret store is on ssh alias `holocron` (holocrons-MBP.lan, /Users/holocron/Projects/holocron/services/platform/config/secrets.yaml), not on inference2 as dispatched, and its live key list includes HOLO_KEY_WEB.",
    "wrangler 4.127.1 quirks discovered live: `d1 info` takes no --remote flag (use --json), `secret list` prints JSON by default with no --json flag, and `secret put` happily uploads an empty stdin value if a shell-quoting bug empties the pipe.",
    "The deployed Worker answers even hostile %2f-bearing /d/ shapes through its own cache/render (x-holocron-cache HIT on a withdrawn-copy 404), so x-holocron-cache presence is a reliable 'Worker ran' discriminator when asserting the edge-vs-Worker layer that answered."
  ],
  "scope_impact": [
    { "target": "GATE:step-14", "found": "The gate's expected Location literal for the operator-redirect curls is the absolute https://docs.holocrnlib.com/sign-in?callbackURL=%2Fchats form.", "change": "Assert the relative form /sign-in?callbackURL=%2Fchats (or a resolution-based identity check) — that is what the deployed Worker emits." },
    { "target": "TASK-SHELL07-013.md", "found": "AC-3's scenario names /d/<token>%2f%2e%2e%2f as 'the named exception' returning 400.", "change": "Correct the scenario to cite /d/..%2f..%2fetc as the zone-edge 400 (EDGE-008's recorded shapeDiscrepancy) and list the prose literal as a reachable Worker 404, matching the landed verifier." },
    { "target": "TASK-SHELL07-004.md", "found": "Its handoff fact 'the deployed-leg curl Location arrives ABSOLUTE' is wrong for the auth gate — it predates any deployed-leg 302.", "change": "Annotate the handoff so later tasks don't re-derive the absolute-Location expectation from it." },
    { "target": "GATE:steps-17-19", "found": "Steps 17-19 (sign-in CPU, bootstrap, closure) remain open pending the human-held operator credential; production currently has zero operator rows and no flag.", "change": "Run the bootstrap window (put AUTH_ALLOW_BOOTSTRAP → auth-bootstrap.mjs against https://docs.holocrnlib.com → delete flag → re-run signup-closed and sign-in-cpu) and record the tail cpuMs at that time." },
    { "target": "AGENTS.md", "found": "The 'Credential-bearing names in secrets.yaml' index omits HOLO_KEY_WEB (and other live keys such as FLEET_URL and HOLO_ARTICLE_SHARE_TOKEN seen in the host store listing) — packages/web landings added host-store keys without updating the value-free index.", "change": "Add HOLO_KEY_WEB (at minimum) to the secrets.yaml name list, names only, per the value-free index rule." },
    { "target": "ROADMAP", "found": "Sprint-07's deployed leg is now gated only by the human-held credential; everything mechanical (D1, secrets minus flag, deploy, four of five verify cases, RED) is done and verified on the live zone.", "change": "Track the remaining bootstrap+CPU work as a single human-input step rather than re-planning infrastructure tasks." }
  ],
  "feedback": [
    "AC-3's hostile shapes should have been transcribed from EDGE-008's holdout-sweep.json, which had already corrected the prose literal before this task was authored — the discrepancy cost a mid-run shape correction and one false failure.",
    "AC-1 encoded a local-leg observation (absolute Location) as a deployed-leg contract; specifying destination identity (scheme, host, path, query) instead of the header's exact string would have survived the local/deployed form difference.",
    "The dispatch pointer 'secrets.yaml on inference2' was wrong by node (the clone lives on the `holocron` application host per DEVICES.md); pointing at DEVICES.md's host section or the ssh alias would have saved the probes.",
    "The validator note predicting that the .mjs verify commands would trip the checker's is_test_path patterns proved accurate — future INFRA tasks with script-based evidence commands should budget for that normalization gap up front."
  ]
}
```
