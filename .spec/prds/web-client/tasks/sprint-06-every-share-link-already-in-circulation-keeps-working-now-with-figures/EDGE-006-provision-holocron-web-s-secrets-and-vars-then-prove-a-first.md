# TASK: EDGE-006 — Provision holocron-web's secrets and vars, then prove a first UNROUTED deploy end-to-end on real Cloudflare edge

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** cloudflare-workers-implementer · **Type:** CONFIG · **Points:** 5 · **Wave:** A
> **Status:** ✅ Completed (landed under Amendments)
> **Commit:** 2470254966f524d0ba68eb9d3a590771b4478fdc
> **Priority:** P0 · **Assignee:** cloudflare-workers-implementer · **Proposed by:** cloudflare-workers-planner
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no

## What this does

Turn holocron-web from a config-only package into a first, safely-UNROUTED real Cloudflare Worker: add `vars` (ORIGIN_BASE_URL, PUBLIC_DOCS_ORIGIN), add a `deploy:preview` script (`workers_dev: true`, NO routes), create the Worker for the first time ever, attach the two CF Access secrets in the ONLY order that cannot 502 or auto-create the Worker with an empty secret, and prove the whole chain against a real `*.workers.dev` URL on real Cloudflare edge BEFORE any hostname is touched.

## Why

`holocron-web` does not exist as a Worker today — `wrangler secret list --name holocron-web` returns 'Worker not found' — and secrets cannot be attached to a Worker that does not exist. Without the CF Access pair, every circulating link 502s the instant the hostname moves: `getOriginAccessHeaders()` returns null and `origin.ts:148-150` never constructs the hop. This is the single biggest failure mode in the sprint and it is entirely provisioning, not code.

## How to verify

- **AC-1:** `npx wrangler whoami` — exit 0; account d5110b1895ee190e145c0c8756f49879 listed
- **AC-2:** `bash packages/web/scripts/capture-circulating-baseline.sh` — exit 0; prints `baseline: N circulating tokens, M carry figures, gate token: <token>, expected figures: <count>` with M >= 1
- **AC-3:** `set -a; source .env; set +a; curl -sS -o /dev/null -w '%{http_code}\n' -H "CF-Access-Client-Id: $CF_ACCESS_CLIENT_ID" -H "CF-Access-Client-Secret: $CF_ACCESS_CLIENT_SECRET" https://origin-docs.holocrnlib.com/article/share-e2e-figures` — prints 404; the anonymous control prints 403
- **AC-4:** `npx wrangler secret list --name holocron-web` — a JSON array naming exactly CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET
- **AC-5:** `curl -sS -D - "https://holocron-web.<subdomain>.workers.dev/d/<gateToken>" -o /tmp/preflight.html; grep -c '<img ' /tmp/preflight.html` — HTTP/2 200 with x-holocron-cache; img count equals the baseline's expected figures and is >= 1

## Scope

**WRITE-ALLOWED:**

- `packages/web/wrangler.jsonc (MODIFY — vars + workers_dev only; NO routes)`
- `packages/web/package.json (MODIFY — add deploy:preview)`
- `packages/web/scripts/capture-circulating-baseline.sh (NEW)`
- `packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs (NEW — owns this task's real-command proof; bun test, mirrors sprint-05 PLAT-013's subprocess-spawning pattern)`

**WRITE-PROHIBITED:**

- packages/docs-reader/** — the incumbent stays untouched and deployable
- packages/web/e2e/** EXCEPT packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs (NEW, this task's own proof file) — every other lane belongs to other tasks
- packages/web/wrangler.jsonc routes key — EDGE-007 adds it, not this task
- Any file not explicitly listed in WRITE-ALLOWED

## CRITICAL CONSTRAINTS (Never tier)

- MUST follow the FORCED ORDER: `pnpm --filter @holocron/web deploy:preview` (creates the Worker, `workers_dev: true`, NO routes, so docs.holocrnlib.com stays on the incumbent) BEFORE any `wrangler secret put`. Secrets cannot be set on a Worker that does not exist.

- MUST re-run `deploy:preview` AFTER both secrets are set. A secret set after the last deploy is not live until the next deploy — skipping this leaves the running version without credentials and every fetch 502s.

- NEVER probe for a Worker's existence or a secret's absence using a MUTATING verb (`wrangler secret put`, `wrangler deploy`) with stdin redirected from a non-TTY source, or non-interactively. wrangler AUTO-ANSWERS its own interactive 'create this Worker?' prompt with an affirmative default when stdin is not a TTY and WILL create or mutate production state. This is not hypothetical: during planning an orchestrator ran `wrangler secret put ... </dev/null` as a read-only probe, wrangler created `holocron-web` in production and uploaded an EMPTY secret, and three lenses' red proofs were invalidated until the human deleted the Worker. Absence is probed ONLY with a genuinely read-only verb: `wrangler secret list --name holocron-web` or `wrangler deployments list --name holocron-web`.

- NEVER let deploy:preview's config carry a `routes`/`custom_domain` entry. This task must not be able to move the live hostname even by accident.

- MUST use the SAME CF Access pair already verified accepted by the Access policy — a credentialed probe of origin-docs.holocrnlib.com returns 404 against an anonymous 403. Do NOT mint a third pair for this task.

- `vars.ORIGIN_BASE_URL` = `https://origin-docs.holocrnlib.com` and `vars.PUBLIC_DOCS_ORIGIN` = `https://docs.holocrnlib.com` are copied VERBATIM from packages/docs-reader/wrangler.jsonc and packages/platform/src/public-docs.ts. Neither is a new value, and PUBLIC_DOCS_ORIGIN must be byte-identical to the literal three lockstep tests already pin.

- The CF Access pair are SECRETS and arrive ONLY through `wrangler secret put` — never as `vars`, never as literals in any file. `env.server.ts:14-18` states that contract explicitly.

- NEVER echo a CF Access secret value to stdout, a log file, or an artifact.

- STRICTLY: this task's success is verified against a real `*.workers.dev` address on real Cloudflare edge, never against local `wrangler dev`.

## SPECIFICATION

**Objective.** A fully provisioned, fully verified holocron-web reachable at an address no circulating link points at.

**Success state.** `https://holocron-web.<subdomain>.workers.dev/d/<gateToken>` returns 200 with an `x-holocron-cache` header, `cache-control: public, max-age=60, s-maxage=60`, and an `<img ` count equal to the baseline's expected-figure count.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1

GIVEN the wrangler session in this checkout WHEN `wrangler whoami` runs THEN the account id matches the one pinned in packages/docs-reader/wrangler.jsonc and the scope list shows write on workers, workers_scripts and workers_routes; the absent zone-edit and ssl_certs scopes are RECORDED as expected-but-unverified, not remediated here.

- **TDD_STATE:** n/a (tdd_mode skipped)
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs`
- **TEST_FUNCTION:** `EDGE-006 AC-1: the deploy principal can administer the account`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** live wrangler session against the real Cloudflare account d5110b1895ee190e145c0c8756f49879
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t "EDGE-006 AC-1"`
- **GATE STEPS:** 16

**SCENARIO**

```json
{
  "id": "EDGE-006/the-deploy-principal-can-administer-the-account",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "live wrangler whoami against the real Cloudflare account",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the account id does not match packages/docs-reader/wrangler.jsonc's account_id, meaning a deploy from this session would silently target the WRONG account",
      "workers_routes write is absent, so EDGE-007's custom-domain reassignment cannot even be attempted",
      "the scope check is skipped and the sprint discovers the gap only when EDGE-007's live deploy fails AFTER the script has uploaded"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "holocron-web-provisioning-stack",
      "action": {
        "actor": "api_client",
        "steps": [
          "From within EDGE-006 AC-1's `it()`, spawn `npx wrangler whoami` as a real subprocess",
          "Record the account id and the Scope (Access) list verbatim from its real stdout"
        ]
      },
      "end_state": {
        "must_observe": [
          "account id `d5110b1895ee190e145c0c8756f49879`",
          "`workers (write)`, `workers_scripts (write)`, `workers_routes (write)` present in the scope list",
          "`zone (read)` present with no zone write, and ssl_certs absent \u2014 recorded here, not remediated"
        ],
        "must_not_observe": [
          "an account id other than d5110b1895ee190e145c0c8756f49879",
          "an anonymous or unauthenticated whoami response",
          "an empty scope list (0 entries) \u2014 an unauthenticated session prints nothing at all"
        ]
      }
    }
  ]
}
```

### AC-2

GIVEN the production corpus behind the tunnel WHEN capture-circulating-baseline.sh enumerates currently-shared production documents THEN it writes zone-baseline.json naming a gate token whose document carries at least one figure, and exits non-zero naming NO_FIGURE_BEARING_SHARED_DOCUMENT when none qualifies.

- **TDD_STATE:** n/a (tdd_mode skipped)
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs`
- **TEST_FUNCTION:** `EDGE-006 AC-2: the production corpus has a figure-bearing shared document`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** production tunnel origin at https://origin-docs.holocrnlib.com over the real Access-protected connection
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t "EDGE-006 AC-2"`
- **GATE STEPS:** 17

**SCENARIO**

```json
{
  "id": "EDGE-006/the-production-corpus-has-a-figure-bearing-shared-document",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real production tunnel origin, real Access credential, real production Postgres (a DIFFERENT database from the local seed)",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the script silently substitutes a locally-seeded token when the production corpus has no figure-bearing shared document",
      "it reads a local or cached corpus instead of the live tunnel, reporting a baseline that cannot be reproduced at gate time",
      "it reports M >= 1 without the artifact file actually existing",
      "the tunnel origin is replaced by a static fixture or a mocked response, so the script reports a corpus that does not exist on the real production database"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "holocron-web-provisioning-stack",
      "action": {
        "actor": "api_client",
        "steps": [
          "From within EDGE-006 AC-2's `it()`, spawn `bash packages/web/scripts/capture-circulating-baseline.sh` as a real subprocess",
          "Read the printed summary line and the written zone-baseline.json from the real filesystem"
        ]
      },
      "end_state": {
        "must_observe": [
          "`.tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/zone-baseline.json` exists",
          "a printed summary of the shape `baseline: N circulating tokens, M carry figures, gate token: <token>, expected figures: <count>`",
          "`M >= 1`"
        ],
        "must_not_observe": [
          "exit 0 with M = 0",
          "a gate token that does not appear anywhere in the production corpus",
          "a locally-seeded share-e2e-% token used as the gate token"
        ]
      }
    }
  ]
}
```

### AC-3

GIVEN the CF Access service-token pair WHEN a credentialed request and an anonymous control are both issued to the same origin path THEN the credentialed request returns 404 (Access accepted; the origin then correctly reports no such document) and the anonymous control returns 403.

- **TDD_STATE:** n/a (tdd_mode skipped)
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs`
- **TEST_FUNCTION:** `EDGE-006 AC-3: the Access service token is accepted by the policy`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** Access-protected production tunnel origin at origin-docs.holocrnlib.com
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t "EDGE-006 AC-3"`
- **GATE STEPS:** 18

**SCENARIO**

```json
{
  "id": "EDGE-006/the-access-service-token-is-accepted-by-the-policy",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real Access-protected production tunnel origin",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the credentialed and anonymous requests return the SAME status, meaning Access is not distinguishing the credential at all",
      "the check treats 403 on the credentialed request as a pass because 'a response came back'",
      "the halt text reports a secret's length or any value fragment instead of only the policy-acceptance fact \u2014 a length heuristic was floated during planning and proved WRONG: a 54-character secret is valid in this account",
      "the Access headers are omitted entirely and the anonymous 403 is reported as though it were the credentialed result"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "holocron-web-provisioning-stack",
      "action": {
        "actor": "api_client",
        "steps": [
          "From within EDGE-006 AC-3's `it()`, read the CF Access pair from process.env (never print it)",
          "Issue one credentialed GET and one anonymous GET to the same origin path via real fetch() calls",
          "Compare the two real status codes"
        ]
      },
      "end_state": {
        "must_observe": [
          "credentialed request -> `404`",
          "anonymous control -> `403`"
        ],
        "must_not_observe": [
          "credentialed request -> `403`, meaning the policy is not accepting the token",
          "any secret value printed to stdout or a log",
          "any message speculating about the secret's character count",
          "an empty or absent status code (0) from a request that never reached Access"
        ]
      }
    }
  ]
}
```

### AC-4

GIVEN holocron-web does not exist WHEN deploy:preview runs FIRST and only then the two CF Access secrets are set THEN `wrangler secret list --name holocron-web` names exactly both secrets, and docs.holocrnlib.com is untouched throughout.

- **TDD_STATE:** n/a (tdd_mode skipped)
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs`
- **TEST_FUNCTION:** `EDGE-006 AC-4: the Worker is created then credentialed in the forced order`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real Cloudflare Workers control plane (account d5110b1895ee190e145c0c8756f49879)
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t "EDGE-006 AC-4"`
- **GATE STEPS:** 19

**SCENARIO**

```json
{
  "id": "EDGE-006/the-worker-is-created-then-credentialed-in-the-forced-order",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real Cloudflare Workers control plane, first-ever deploy of holocron-web",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "a secret put is attempted BEFORE the Worker exists \u2014 with a non-TTY stdin wrangler auto-answers its own create prompt and silently creates the Worker with an EMPTY secret, which is exactly what happened during planning",
      "the post-secret re-deploy is skipped, so the RUNNING version carries no credentials and every fetch 502s",
      "either secret name is missing from the post-put list and the task is reported done anyway",
      "deploy:preview's config carries a routes entry, moving the live hostname from a task that must not be able to"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "holocron-web-provisioning-stack",
      "action": {
        "actor": "api_client",
        "steps": [
          "From within EDGE-006 AC-4's `it()`, spawn `pnpm --filter @holocron/web deploy:preview` as a real subprocess (workers_dev true, no routes)",
          "Spawn `wrangler secret put CF_ACCESS_CLIENT_ID --name holocron-web`, piping the real value from process.env via stdin (never `/dev/null`)",
          "Spawn `wrangler secret put CF_ACCESS_CLIENT_SECRET --name holocron-web` the same way",
          "Spawn `wrangler secret list --name holocron-web` (read-only) and parse its real JSON output",
          "Re-spawn `pnpm --filter @holocron/web deploy:preview` so the running version carries the secrets",
          "Spawn the read-only `curl ... docs.holocrnlib.com ... | grep -ci x-holocron-cache` incumbent-untouched check"
        ]
      },
      "end_state": {
        "must_observe": [
          "deploy:preview exits 0 and prints a `https://holocron-web.<subdomain>.workers.dev` address",
          "both secret put invocations print `Success! Uploaded secret`",
          "the secret list names exactly `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET`",
          "docs.holocrnlib.com still answers from the incumbent with NO x-holocron-cache header \u2014 `curl -sS -D - -o /dev/null https://docs.holocrnlib.com/d/share-e2e-figures | grep -ci x-holocron-cache` prints `0`"
        ],
        "must_not_observe": [
          "docs.holocrnlib.com appearing in the deploy:preview output as a bound route",
          "either secret name missing from the list output",
          "a secret put invoked before the Worker existed",
          "an empty secret value uploaded"
        ]
      }
    }
  ]
}
```

### AC-5 — PRIMARY

GIVEN the preview deploy carries both secrets and both vars WHEN the production gate token is fetched at the `*.workers.dev` address BEFORE any route moves THEN the response is 200 with an `x-holocron-cache` header, the 60s cache pair, and an `<img ` count equal to the baseline's expected-figure count.

- **TDD_STATE:** n/a (tdd_mode skipped)
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs`
- **TEST_FUNCTION:** `EDGE-006 AC-5: the provisioned Worker serves real production data at a preview address`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real Cloudflare Workers edge (*.workers.dev), real Access-protected tunnel origin, real production Postgres
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t "EDGE-006 AC-5"`
- **GATE STEPS:** 20

**SCENARIO**

```json
{
  "id": "EDGE-006/the-provisioned-worker-serves-real-production-data-at-a-preview-address",
  "primary": true,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real Cloudflare Workers edge + real Access-protected tunnel + real production data",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the vars are missing or wrong and every fetch 502s from ORIGIN_UNREACHABLE_FROM_WORKER",
      "the secrets did not actually attach to the RUNNING version because the re-deploy was skipped, so the origin hop 502s",
      "the figure count is asserted as 'greater than zero images somewhere on the page' instead of MATCHING the baseline's own recorded expected-figure count",
      "the check runs against local `wrangler dev` instead of the real deployed *.workers.dev address, proving nothing about real Cloudflare edge",
      "the origin hop is stubbed, or the response is served from a static fixture, instead of travelling the real Access-protected tunnel to real production data"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "holocron-web-provisioning-stack",
      "action": {
        "actor": "api_client",
        "steps": [
          "Read the gate token and expected-figure count from AC-2's zone-baseline.json on the real filesystem",
          "From within EDGE-006 AC-5's `it()`, real fetch() GET https://holocron-web.<subdomain>.workers.dev/d/<gateToken>, capturing status, headers and body",
          "Count `<img ` occurrences in the real body"
        ]
      },
      "end_state": {
        "must_observe": [
          "HTTP `200`",
          "an `x-holocron-cache:` header line present",
          "`cache-control: public, max-age=60, s-maxage=60`",
          "an `<img ` count EQUAL to AC-2's expected-figure count, and >= 1"
        ],
        "must_not_observe": [
          "HTTP `502`",
          "an `<img ` count of 0",
          "docs.holocrnlib.com answering with this Worker's fingerprint before EDGE-007 runs"
        ]
      }
    }
  ]
}
```

## TEST CRITERIA

| ID | Maps to | Boolean statement | Verify |
|----|---------|-------------------|--------|
| TC-1 | AC-1 | The deploy principal has the scopes this task and EDGE-007 need, and the absent zone-edit scope is recorded as expected-but-unverified. | `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t "EDGE-006 AC-1"` |
| TC-2 | AC-2 | The production corpus is proven to contain a real, currently-shared, figure-bearing document before any provisioning proceeds. | `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t "EDGE-006 AC-2"` |
| TC-3 | AC-3 | The CF Access service token is proven ACCEPTED by the policy via the 404-vs-403 split, not merely present in the shell. | `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t "EDGE-006 AC-3"` |
| TC-4 | AC-4 | The Worker is created and both origin-access secrets attached in the forced, incident-proof order, confirmed by a READ-ONLY list. | `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t "EDGE-006 AC-4"` |
| TC-5 | AC-4 | docs.holocrnlib.com is untouched throughout — it still answers from the incumbent with no x-holocron-cache header. | `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t "EDGE-006 TC-5"` |
| TC-6 | AC-5 | The fully provisioned Worker resolves a real production figure-bearing document on a real *.workers.dev address before any hostname is touched. | `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t "EDGE-006 AC-5"` |

## READING LIST

- `packages/docs-reader/wrangler.jsonc` — ORIGIN_BASE_URL and account_id are copied VERBATIM from here, never re-derived.
- `packages/web/lib/env.server.ts:14-18,40-43,53-60` — The binding names this task provisions and the explicit contract that secrets never arrive as vars.
- `packages/web/lib/public-reader/origin.ts:148-150` — Where a missing credential turns into a 502 — the failure this task's ordering prevents.
- `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/SPRINT.md` — Gate steps 16-20 are the exact literal commands and expected outputs these ACs automate. Do not diverge from the locked text.
- `.tmp/kb-sprint-tasks-plan/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/MERGE-ANALYSIS.md` — The orchestrator's own incident report — an auto-created Worker with an empty secret — is why this task's ordering and its mutating-verb NEVER exist.

## DESIGN

**Pattern.** Two deploy targets distinguished by config state at the moment each runs: deploy:preview with workers_dev and no routes, then (in EDGE-007) deploy with the custom domain. The Worker is fully exercised at an address no circulating link points at before the hostname moves.

**Anti-pattern.** Collapsing deploy:preview and the real cutover into one invocation. That makes the first-ever deploy of a never-deployed Worker also the production cutover, with no secrets attached and no independent proof its origin hop works.

**Interaction notes.**

- EDGE-007 later flips workers_dev to false and ADDS the routes entry to this same wrangler.jsonc — a cross-wave (A -> E) edit to a file this task also writes. Only same-wave collisions are prohibited.
- This task ships capture-circulating-baseline.sh; EDGE-007 ships poll-circulating-token.sh. Both are invoked by path from the committed gate steps.

## AGENT INSTRUCTIONS (TDD flow per AC)

`tdd_mode: skipped` — no RED→GREEN ceremony. The integration/real-services proof is NOT waived: every AC below is verified against real services and its evidence captured under `.tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/e2e-evidence/`.

**RED PROOF.** `tdd_mode: skipped` — a CONFIG task with no RED→GREEN ceremony. The real-services proof is not waived. The RED state is observable today with one read-only command: `wrangler secret list --name holocron-web` returns 'Worker not found', and `curl -sS -D - -o /dev/null https://docs.holocrnlib.com/d/<any-token> | grep -ci x-holocron-cache` prints 0 because the incumbent still owns the hostname. Capture both to the evidence directory BEFORE provisioning. Use ONLY read-only verbs to capture that state — a mutating probe creates the very Worker whose absence is being recorded.

## VERIFICATION GATES

- **principal:** `npx wrangler whoami` — exit 0; correct account; workers/workers_scripts/workers_routes write
- **production figure-bearing token:** `bash packages/web/scripts/capture-circulating-baseline.sh` — exit 0; M >= 1; zone-baseline.json written
- **Access policy acceptance:** `set -a; source .env; set +a; curl -sS -o /dev/null -w '%{http_code}\n' -H "CF-Access-Client-Id: $CF_ACCESS_CLIENT_ID" -H "CF-Access-Client-Secret: $CF_ACCESS_CLIENT_SECRET" https://origin-docs.holocrnlib.com/article/share-e2e-figures` — 404 credentialed vs 403 anonymous
- **secrets attached:** `npx wrangler secret list --name holocron-web` — both CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET listed
- **preview serves production data:** `curl -sS -D - "https://holocron-web.<subdomain>.workers.dev/d/<gateToken>" -o /tmp/preflight.html` — HTTP/2 200 with x-holocron-cache and the baseline's figure count
- **hostname untouched:** `curl -sS -D - -o /dev/null https://docs.holocrnlib.com/d/share-e2e-figures | grep -ci x-holocron-cache` — prints 0 — the incumbent still owns the hostname after this task

## REVIEW CRITERIA

- Confirm the ORDER: deploy FIRST, then secrets, then RE-DEPLOY. A secret set after the last deploy is not live until the next one.
- Confirm no mutating verb was used to probe for absence. wrangler auto-creates on a non-TTY stdin — this has already happened once in this sprint's planning.
- Confirm deploy:preview's config carries NO routes entry. This task must be incapable of moving the hostname.
- Confirm the CF Access values arrived via `wrangler secret put` and appear in NO file as vars or literals.
- Confirm AC-5 ran against the real *.workers.dev address, not local wrangler dev.
- Confirm the figure count MATCHES the baseline's recorded expectation rather than being asserted as 'more than zero'.
- Confirm docs.holocrnlib.com still answers from the incumbent when this task is done.

## DEPENDENCIES

- **Depends on:** —
- **Blocks:** EDGE-007

## NOTES

- The absent zone-edit and ssl_certs scopes are recorded here as EXPECTED-BUT-UNVERIFIED. The two edge lenses disagreed on whether they are needed to REASSIGN an existing custom domain; neither position can be settled without attempting the attach, which IS the production change. EDGE-007 halts with INSUFFICIENT_ZONE_SCOPE if it is refused, naming both remedies — moving the domain by hand in the dashboard is recommended over minting a zone-edit token for a once-ever action.

## REQUIREMENT-CONTRACT v1 (machine-readable)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "EDGE-006",
  "tdd_mode": "skipped",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": false,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "holocron-web-provisioning-stack": {
      "description": "holocron-web does not exist as a Worker (verified: `wrangler secret list --name holocron-web` -> 'Worker not found'). The Cloudflare account matches packages/docs-reader/wrangler.jsonc's account_id, reached via a real wrangler session with workers/workers_scripts/workers_routes write. The CF Access service-token pair has been rotated and independently verified accepted. The production Postgres behind the tunnel is a DIFFERENT database from the local seeded one \u2014 this task's evidence must come from the real tunnel, never the local harness.",
      "seed_method": "recorded_external",
      "records": [
        "`wrangler secret list --name holocron-web` returns the literal 'not found' before this task begins",
        "the .env CF Access pair is verified accepted: credentialed probe of origin-docs.holocrnlib.com returns 404; anonymous control returns 403",
        "packages/docs-reader/wrangler.jsonc's ORIGIN_BASE_URL and account_id are the literals this task copies, never re-derives"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the wrangler session in this checkout WHEN `wrangler whoami` runs THEN the account id matches the one pinned in packages/docs-reader/wrangler.jsonc and the scope list shows write on workers, workers_scripts and workers_routes; the absent zone-edit and ssl_certs scopes are RECORDED as expected-but-unverified, not remediated here.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs",
      "test_function": "EDGE-006 AC-1: the deploy principal can administer the account",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t \"EDGE-006 AC-1\"",
      "test_tier": "integration",
      "verification_service": "live wrangler session against the real Cloudflare account d5110b1895ee190e145c0c8756f49879",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "id": "EDGE-006/the-deploy-principal-can-administer-the-account",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "live wrangler whoami against the real Cloudflare account",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the account id does not match packages/docs-reader/wrangler.jsonc's account_id, meaning a deploy from this session would silently target the WRONG account",
            "workers_routes write is absent, so EDGE-007's custom-domain reassignment cannot even be attempted",
            "the scope check is skipped and the sprint discovers the gap only when EDGE-007's live deploy fails AFTER the script has uploaded"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "holocron-web-provisioning-stack",
            "action": {
              "actor": "api_client",
              "steps": [
                "From within EDGE-006 AC-1's `it()`, spawn `npx wrangler whoami` as a real subprocess",
                "Record the account id and the Scope (Access) list verbatim from its real stdout"
              ]
            },
            "end_state": {
              "must_observe": [
                "account id `d5110b1895ee190e145c0c8756f49879`",
                "`workers (write)`, `workers_scripts (write)`, `workers_routes (write)` present in the scope list",
                "`zone (read)` present with no zone write, and ssl_certs absent \u2014 recorded here, not remediated"
              ],
              "must_not_observe": [
                "an account id other than d5110b1895ee190e145c0c8756f49879",
                "an anonymous or unauthenticated whoami response",
                "an empty scope list (0 entries) \u2014 an unauthenticated session prints nothing at all"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the production corpus behind the tunnel WHEN capture-circulating-baseline.sh enumerates currently-shared production documents THEN it writes zone-baseline.json naming a gate token whose document carries at least one figure, and exits non-zero naming NO_FIGURE_BEARING_SHARED_DOCUMENT when none qualifies.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs",
      "test_function": "EDGE-006 AC-2: the production corpus has a figure-bearing shared document",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t \"EDGE-006 AC-2\"",
      "test_tier": "integration",
      "verification_service": "production tunnel origin at https://origin-docs.holocrnlib.com over the real Access-protected connection",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "id": "EDGE-006/the-production-corpus-has-a-figure-bearing-shared-document",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real production tunnel origin, real Access credential, real production Postgres (a DIFFERENT database from the local seed)",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the script silently substitutes a locally-seeded token when the production corpus has no figure-bearing shared document",
            "it reads a local or cached corpus instead of the live tunnel, reporting a baseline that cannot be reproduced at gate time",
            "it reports M >= 1 without the artifact file actually existing",
            "the tunnel origin is replaced by a static fixture or a mocked response, so the script reports a corpus that does not exist on the real production database"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "holocron-web-provisioning-stack",
            "action": {
              "actor": "api_client",
              "steps": [
                "From within EDGE-006 AC-2's `it()`, spawn `bash packages/web/scripts/capture-circulating-baseline.sh` as a real subprocess",
                "Read the printed summary line and the written zone-baseline.json from the real filesystem"
              ]
            },
            "end_state": {
              "must_observe": [
                "`.tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/zone-baseline.json` exists",
                "a printed summary of the shape `baseline: N circulating tokens, M carry figures, gate token: <token>, expected figures: <count>`",
                "`M >= 1`"
              ],
              "must_not_observe": [
                "exit 0 with M = 0",
                "a gate token that does not appear anywhere in the production corpus",
                "a locally-seeded share-e2e-% token used as the gate token"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the CF Access service-token pair WHEN a credentialed request and an anonymous control are both issued to the same origin path THEN the credentialed request returns 404 (Access accepted; the origin then correctly reports no such document) and the anonymous control returns 403.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs",
      "test_function": "EDGE-006 AC-3: the Access service token is accepted by the policy",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t \"EDGE-006 AC-3\"",
      "test_tier": "integration",
      "verification_service": "Access-protected production tunnel origin at origin-docs.holocrnlib.com",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "id": "EDGE-006/the-access-service-token-is-accepted-by-the-policy",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real Access-protected production tunnel origin",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the credentialed and anonymous requests return the SAME status, meaning Access is not distinguishing the credential at all",
            "the check treats 403 on the credentialed request as a pass because 'a response came back'",
            "the halt text reports a secret's length or any value fragment instead of only the policy-acceptance fact \u2014 a length heuristic was floated during planning and proved WRONG: a 54-character secret is valid in this account",
            "the Access headers are omitted entirely and the anonymous 403 is reported as though it were the credentialed result"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "holocron-web-provisioning-stack",
            "action": {
              "actor": "api_client",
              "steps": [
                "From within EDGE-006 AC-3's `it()`, read the CF Access pair from process.env (never print it)",
                "Issue one credentialed GET and one anonymous GET to the same origin path via real fetch() calls",
                "Compare the two real status codes"
              ]
            },
            "end_state": {
              "must_observe": [
                "credentialed request -> `404`",
                "anonymous control -> `403`"
              ],
              "must_not_observe": [
                "credentialed request -> `403`, meaning the policy is not accepting the token",
                "any secret value printed to stdout or a log",
                "any message speculating about the secret's character count",
                "an empty or absent status code (0) from a request that never reached Access"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN holocron-web does not exist WHEN deploy:preview runs FIRST and only then the two CF Access secrets are set THEN `wrangler secret list --name holocron-web` names exactly both secrets, and docs.holocrnlib.com is untouched throughout.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs",
      "test_function": "EDGE-006 AC-4: the Worker is created then credentialed in the forced order",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t \"EDGE-006 AC-4\"",
      "test_tier": "integration",
      "verification_service": "real Cloudflare Workers control plane (account d5110b1895ee190e145c0c8756f49879)",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "id": "EDGE-006/the-worker-is-created-then-credentialed-in-the-forced-order",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real Cloudflare Workers control plane, first-ever deploy of holocron-web",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "a secret put is attempted BEFORE the Worker exists \u2014 with a non-TTY stdin wrangler auto-answers its own create prompt and silently creates the Worker with an EMPTY secret, which is exactly what happened during planning",
            "the post-secret re-deploy is skipped, so the RUNNING version carries no credentials and every fetch 502s",
            "either secret name is missing from the post-put list and the task is reported done anyway",
            "deploy:preview's config carries a routes entry, moving the live hostname from a task that must not be able to"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "holocron-web-provisioning-stack",
            "action": {
              "actor": "api_client",
              "steps": [
                "From within EDGE-006 AC-4's `it()`, spawn `pnpm --filter @holocron/web deploy:preview` as a real subprocess (workers_dev true, no routes)",
                "Spawn `wrangler secret put CF_ACCESS_CLIENT_ID --name holocron-web`, piping the real value from process.env via stdin (never `/dev/null`)",
                "Spawn `wrangler secret put CF_ACCESS_CLIENT_SECRET --name holocron-web` the same way",
                "Spawn `wrangler secret list --name holocron-web` (read-only) and parse its real JSON output",
                "Re-spawn `pnpm --filter @holocron/web deploy:preview` so the running version carries the secrets",
                "Spawn the read-only `curl ... docs.holocrnlib.com ... | grep -ci x-holocron-cache` incumbent-untouched check"
              ]
            },
            "end_state": {
              "must_observe": [
                "deploy:preview exits 0 and prints a `https://holocron-web.<subdomain>.workers.dev` address",
                "both secret put invocations print `Success! Uploaded secret`",
                "the secret list names exactly `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET`",
                "docs.holocrnlib.com still answers from the incumbent with NO x-holocron-cache header \u2014 `curl -sS -D - -o /dev/null https://docs.holocrnlib.com/d/share-e2e-figures | grep -ci x-holocron-cache` prints `0`"
              ],
              "must_not_observe": [
                "docs.holocrnlib.com appearing in the deploy:preview output as a bound route",
                "either secret name missing from the list output",
                "a secret put invoked before the Worker existed",
                "an empty secret value uploaded"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-5",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the preview deploy carries both secrets and both vars WHEN the production gate token is fetched at the `*.workers.dev` address BEFORE any route moves THEN the response is 200 with an `x-holocron-cache` header, the 60s cache pair, and an `<img ` count equal to the baseline's expected-figure count.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs",
      "test_function": "EDGE-006 AC-5: the provisioned Worker serves real production data at a preview address",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t \"EDGE-006 AC-5\"",
      "test_tier": "integration",
      "verification_service": "real Cloudflare Workers edge (*.workers.dev), real Access-protected tunnel origin, real production Postgres",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "id": "EDGE-006/the-provisioned-worker-serves-real-production-data-at-a-preview-address",
        "primary": true,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real Cloudflare Workers edge + real Access-protected tunnel + real production data",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the vars are missing or wrong and every fetch 502s from ORIGIN_UNREACHABLE_FROM_WORKER",
            "the secrets did not actually attach to the RUNNING version because the re-deploy was skipped, so the origin hop 502s",
            "the figure count is asserted as 'greater than zero images somewhere on the page' instead of MATCHING the baseline's own recorded expected-figure count",
            "the check runs against local `wrangler dev` instead of the real deployed *.workers.dev address, proving nothing about real Cloudflare edge",
            "the origin hop is stubbed, or the response is served from a static fixture, instead of travelling the real Access-protected tunnel to real production data"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "holocron-web-provisioning-stack",
            "action": {
              "actor": "api_client",
              "steps": [
                "Read the gate token and expected-figure count from AC-2's zone-baseline.json on the real filesystem",
                "From within EDGE-006 AC-5's `it()`, real fetch() GET https://holocron-web.<subdomain>.workers.dev/d/<gateToken>, capturing status, headers and body",
                "Count `<img ` occurrences in the real body"
              ]
            },
            "end_state": {
              "must_observe": [
                "HTTP `200`",
                "an `x-holocron-cache:` header line present",
                "`cache-control: public, max-age=60, s-maxage=60`",
                "an `<img ` count EQUAL to AC-2's expected-figure count, and >= 1"
              ],
              "must_not_observe": [
                "HTTP `502`",
                "an `<img ` count of 0",
                "docs.holocrnlib.com answering with this Worker's fingerprint before EDGE-007 runs"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The deploy principal has the scopes this task and EDGE-007 need, and the absent zone-edit scope is recorded as expected-but-unverified.",
      "maps_to_ac": "AC-1",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t \"EDGE-006 AC-1\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The production corpus is proven to contain a real, currently-shared, figure-bearing document before any provisioning proceeds.",
      "maps_to_ac": "AC-2",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t \"EDGE-006 AC-2\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "The CF Access service token is proven ACCEPTED by the policy via the 404-vs-403 split, not merely present in the shell.",
      "maps_to_ac": "AC-3",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t \"EDGE-006 AC-3\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "The Worker is created and both origin-access secrets attached in the forced, incident-proof order, confirmed by a READ-ONLY list.",
      "maps_to_ac": "AC-4",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t \"EDGE-006 AC-4\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "docs.holocrnlib.com is untouched throughout \u2014 it still answers from the incumbent with no x-holocron-cache header.",
      "maps_to_ac": "AC-4",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t \"EDGE-006 TC-5\""
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "The fully provisioned Worker resolves a real production figure-bearing document on a real *.workers.dev address before any hostname is touched.",
      "maps_to_ac": "AC-5",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t \"EDGE-006 AC-5\""
    }
  ]
}
-->

## Amendments (cycle 1, 2026-09-12 — probe-confirmed by cloudflare-workers-reviewer)

**AC-2 — figure-bearing clause unobservable on today's production corpus.** Original criterion: `capture-circulating-baseline.sh` exits 0 printing `M carry figures` with M ≥ 1. Probe evidence: the reviewer independently re-ran the script (2026-09-12T07:25:51Z): it examined 888 candidates via `list_documents` + a 16-query FTS battery and found **28 currently-circulating tokens, 0 carrying figures** — exit 1 naming `NO_FIGURE_BEARING_SHARED_DOCUMENT`, exactly the contracted halt branch (`capture-circulating-baseline.sh:193-220`). The counting surface was verified correct (figures render from `![alt](src)` markdown via `Figure.tsx` / `DocumentBody { markdown, assetBase }`). Replacement criterion: the script enumerates the REAL production corpus, reports the true counts, and exercises its halt branch against the real zone. The gate's "with its figures loaded" clause stays a live human-gate condition (step 17 HALT): it becomes observable only when a figure-bearing document is genuinely shared in production (or via MCP-005's post-cutover throwaway flow). NOT reworded, NOT substituted with a fixture.

**AC-5 — preview document path blocked upstream of provisioning by two production defects (both now FIX tasks gating EDGE-007).** Original criterion: the full chain (Worker → origin → rendered document) proves 200 on the preview address. Probe evidence: `curl https://holocron-web.justin-d51.workers.dev/d/<real circulating token>` → 404 body `error code: 1042` WITH `x-holocron-cache: MISS` + the 60s cache pair — the Worker is live, provisioned and un-routed, but (1) `packages/web/proxy.ts:170` fills the cache via `fetch(request.url)`, a same-zone self-subrequest real edge refuses with 1042 (local `wrangler dev` masks it), and the 404/1042 body then enters `caches.default` for 60s via the 200/404 branch at `proxy.ts:198-215`; (2) credentialed `Accept: application/json` against the production origin returns `200 text/html` (the deployed image predates the JSON branch), which `origin.ts:180-181` fail-closes. Provisioning itself IS proven: the asset route's Access hop returns a real origin 404 (not the unbound-bindings 502), proving vars + both secrets live on edge. Replacement criterion: AC-1/AC-3/AC-4 stand as delivered; the document-path proof moves to FIX-EDGE-006-1 (self service binding + cache gating) and FIX-EDGE-006-2 (production platform JSON release), both hard dependencies of EDGE-007, with the full-chain preflight proof running at gate step 20 before any route moves.

**TC-2** shares AC-2's amendment (the gate-token/figure expectation on the real corpus).

**TC-6** shares AC-5's amendment (the preview figure-count MATCH assertion at `edge-006-provisioning.test.mjs:504-507` honestly fails against the real workers.dev address until both FIX tasks land).
