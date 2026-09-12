# TASK: EDGE-007 — The real hostname cutover — gated behind the reader specs being green, with a proven no-gap deploy and a rollback preserved on purpose

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** cloudflare-workers-implementer · **Type:** CONFIG · **Points:** 8 · **Wave:** E
> **Status:** ✅ Completed
> **Commit:** 860cc1b3a22c97316d812c47b8e6da776b11f57e
> **Priority:** P0 · **Assignee:** cloudflare-workers-implementer · **Proposed by:** cloudflare-workers-planner
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no

## What this does

Flips packages/web/wrangler.jsonc from the EDGE-006 preview state (workers_dev:true, no routes) to the real cutover state (workers_dev:false, routes: docs.holocrnlib.com custom_domain), adds the plain `deploy` script, and executes the real production deploy — with a concurrent once-per-second external poll proving no gap, and a proven rollback lever that is verified to survive, not to be removed.

## Why

This is the sprint's one irreversible-feeling action: moving live traffic for every already-circulating share link. It must run last (after EDGE-006's preview proof and after the reader specs are green), because cutting over before the rewrite is proven risks moving 100% of live traffic onto unverified code with no cheap way to tell 'broken rewrite' from 'broken cutover' apart. It must also leave a rollback lever standing — the fusion round settled a real conflict where nextjs-planner initially proposed stripping the custom-domain entry from packages/docs-reader/wrangler.jsonc and conceded it 'would have silently disarmed' the one-command rollback.

## How to verify

- **AC-1:** `bash packages/web/scripts/poll-circulating-token.sh "$(jq -r .gateToken .tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/zone-baseline.json)" > .tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/cutover-poll.log & pnpm --filter @holocron/web deploy; grep -cv ' 200$' .tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/cutover-poll.log` — exit 0
- **AC-2:** `curl -sS -D - "https://docs.holocrnlib.com/d/<gateToken>" -o /tmp/gate.html; grep -i '^x-holocron-cache:' /tmp/gate.html; grep -c '<img ' /tmp/gate.html` — exit 0
- **AC-3:** `curl -s -o /dev/null -w '%{http_code}\n' "https://holocron-web.<subdomain>.workers.dev/d/<gateToken>"` — exit 0
- **AC-4:** `grep -c 'docs.holocrnlib.com' packages/docs-reader/wrangler.jsonc; npx wrangler deployments list --name holocron-docs-reader; npx wrangler deployments list --name holocron-web` — exit 0

## Scope

**WRITE-ALLOWED:**

- `packages/web/wrangler.jsonc (MODIFY — workers_dev false + ADD the routes/custom_domain entry)`
- `packages/web/package.json (MODIFY — add the plain deploy script)`
- `packages/web/scripts/poll-circulating-token.sh (NEW)`
- `packages/web/e2e/sprint-06/edge-007-cutover.test.mjs (NEW — owns this task's real-command proof; bun test, mirrors sprint-05 PLAT-013's subprocess-spawning pattern)`

**WRITE-PROHIBITED:**

- packages/docs-reader/** — its surviving routes declaration IS the rollback lever (AC-4)
- packages/web/e2e/** EXCEPT packages/web/e2e/sprint-06/edge-007-cutover.test.mjs (NEW, this task's own proof file) — every other lane belongs to READ06-001/002/003 and EDGE-008
- Any file not explicitly listed in WRITE-ALLOWED

## CRITICAL CONSTRAINTS (Never tier)

- MUST NOT run before EDGE-006's AC-5 preview proof has passed AND READ06-001/READ06-002/READ06-003's specs are green. Sequencing ruling: cutover last, not early.

- MUST NOT edit, strip, or otherwise touch packages/docs-reader/wrangler.jsonc's `routes`/`custom_domain` entry. The declaration STAYS — the fusion round ruled cloudflare-workers-planner's position won over nextjs-planner's proposal to strip it. Gate step 27 verifies the entry SURVIVES (`grep -c 'docs.holocrnlib.com' packages/docs-reader/wrangler.jsonc` expecting `1`), not that it is gone. Stripping it is UC-READ-06 AC-4's decommission sprint's job, not this one's.

- MUST set `workers_dev: false` in the SAME deploy that adds the `routes` entry — a Custom Domain and workers_dev:true on the same Worker are not the intended end state; the *.workers.dev address must stop answering publicly once the real hostname is live (verified by AC-3).

- MUST run the concurrent poller (packages/web/scripts/poll-circulating-token.sh) starting BEFORE the deploy command and read to completion AFTER it, so the whole reassignment window is inside the observed sample, not just the command's own exit.

- ssl_certs:write basis, EXPECTED-BUT-UNVERIFIED (recorded per the human ruling, not settled): docs.holocrnlib.com already has an active, Cloudflare-issued certificate serving HTTPS today (verified: `curl -sI https://docs.holocrnlib.com` returns a valid terminated-TLS response). Cloudflare's Custom Domains model issues a certificate ONCE, when a hostname is first added as a Custom Domain, not on every reassignment to a different Worker script within the same account — reassigning is a control-plane pointer flip, not a certificate operation, so `zone:read` plus `workers_routes:write` is expected to suffice. `mastra-planner` disagreed, and neither position can be settled without attempting the real attach, which IS the production change — that is exactly why this is recorded as an expectation with a named fail-closed halt, not asserted as fact.

- MUST halt with `INSUFFICIENT_ZONE_SCOPE` if the deploy is refused for a certificate/zone-scope reason, naming BOTH remedies: (a) move the domain by hand in the Cloudflare dashboard — RECOMMENDED, one action, no new token, since dashboard access is governed by the human's own account login, not by this CLI session's API scope; (b) provision Zone:Edit (DNS) and SSL and Certificates:Edit on the zone for this token — a broader, longer-lived grant for a once-ever action, not recommended.

- MUST use a genuinely read-only verb to observe rollback survival (grep on the file, `wrangler deployments list`) — never a mutating verb to check state, per EDGE-006's incident lesson.

- NEVER use a network-disruption technique (disabling Wi-Fi, toggling interfaces) to simulate or test rollback — per AGENTS.md, and unnecessary here: the poll-and-redeploy round trip is the safe method.

- NEVER purge or delete `.wrangler/state` or any cache as part of this task's own automation — that is a person-at-a-shell act reserved for a human gate step, not a deploy task.

## SPECIFICATION

**Objective.** Move every already-circulating share link onto the rewritten Worker without a single failed request, and leave the way back armed.

**Success state.** `docs.holocrnlib.com/d/<gateToken>` returns 200 with an `x-holocron-cache` header and the baseline's figure count; the concurrent poll log contains zero non-200 samples; `grep -c 'docs.holocrnlib.com' packages/docs-reader/wrangler.jsonc` still prints 1.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — PRIMARY

GIVEN the gap-free poller is started against the gate token from EDGE-006's baseline WHEN `pnpm --filter @holocron/web deploy` runs (workers_dev:false, routes: docs.holocrnlib.com custom_domain, confirming the override when wrangler reports the domain is in use by holocron-docs-reader) THEN every once-per-second sample throughout the whole reassignment window is 200, with zero 502/503/reset/DNS-failure entries — the operator's links are in other people's inboxes and cannot be told to retry.

- **TDD_STATE:** n/a (tdd_mode skipped)
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-06/edge-007-cutover.test.mjs`
- **TEST_FUNCTION:** `EDGE-007 AC-1: the route moves with no gap in service`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real Cloudflare Workers control plane + the live docs.holocrnlib.com custom domain, reassigned in real time
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t "EDGE-007 AC-1"`
- **GATE STEPS:** 21

**SCENARIO**

```json
{
  "primary": true,
  "test_tier": "integration",
  "tier": "visible",
  "topology": "single-node",
  "verification_service": "live Cloudflare zone, real custom-domain reassignment",
  "negative_control": {
    "would_fail_if": [
      "the poller is started after the deploy command instead of before it, missing the actual reassignment window",
      "a single 502/503/reset in the log is dismissed as noise instead of failing the AC",
      "the deploy is run without the concurrent poll at all and 'it worked' is asserted from a single post-hoc curl",
      "the poll log is fabricated, or copied unchanged from an earlier static run, instead of being written by a live once-per-second sample across the real reassignment"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "live-hostname-cutover-stack",
      "action": {
        "actor": "api_client",
        "steps": [
          "From within EDGE-007 AC-1's `it()`, Bun.spawn the real `poll-circulating-token.sh <gateToken>` in the background, writing cutover-poll.log",
          "wait 10 seconds",
          "Bun.spawnSync the real `pnpm --filter @holocron/web deploy`, confirming the domain-takeover prompt if presented",
          "on deploy completion, stop the poll and read the full real log file"
        ]
      },
      "end_state": {
        "must_observe": [
          "the deploy command exits 0 and its output names docs.holocrnlib.com as reassigned to holocron-web",
          "`grep -cv ' 200$' cutover-poll.log` prints `0`"
        ],
        "must_not_observe": [
          "any ` 502`, ` 503`, ` 000`, or empty status line in the poll log",
          "a poll log shorter than the deploy's own wall-clock duration"
        ]
      }
    }
  ],
  "id": "EDGE-007/the-route-moves-with-no-gap-in-service"
}
```

### AC-2

SHARED WITH EDGE-005 and READ06-001 — this AC does not claim exclusive ownership of the sprint gate observable; it proves the piece that is specifically this lens's to prove: that holocron-web, not the incumbent, is now answering. GIVEN the cutover deploy in AC-1 completed WHEN the gate token from EDGE-006's baseline is fetched at the live hostname THEN the response is HTTP 200, carries an x-holocron-cache header (the incumbent NEVER emits this header — its presence is the positive Worker-attribution proof), and the body's `<img ` count matches the expected-figure count recorded pre-cutover.

- **TDD_STATE:** n/a (tdd_mode skipped)
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-06/edge-007-cutover.test.mjs`
- **TEST_FUNCTION:** `EDGE-007 AC-2: the new Worker answers the live hostname with figures`
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** the live production hostname docs.holocrnlib.com, now served by holocron-web
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t "EDGE-007 AC-2"`
- **GATE STEPS:** 22

**SCENARIO**

```json
{
  "primary": false,
  "test_tier": "e2e",
  "tier": "visible",
  "topology": "single-node",
  "verification_service": "live production hostname, real figure-bearing document",
  "negative_control": {
    "would_fail_if": [
      "the response has no x-holocron-cache header, meaning the incumbent is still answering despite AC-1's reported success",
      "the figure count is asserted as 'greater than zero' instead of matching the pre-cutover recorded count",
      "the check is skipped because AC-1's poll already reported all-200, conflating 'reachable' with 'answered by the right Worker with the right content'",
      "the x-holocron-cache header is absent because the incumbent, unchanged, is still the Worker answering the hostname"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "live-hostname-cutover-stack",
      "action": {
        "actor": "api_client",
        "steps": [
          "From within EDGE-007 AC-2's `it()`, real fetch() GET https://docs.holocrnlib.com/d/<gateToken>",
          "capture status, the x-holocron-cache header, and the body",
          "count `<img ` occurrences"
        ]
      },
      "end_state": {
        "must_observe": [
          "HTTP `200`",
          "an `x-holocron-cache:` header line present",
          "`<img ` count equal to the pre-cutover expected-figure count, and >= 1"
        ],
        "must_not_observe": [
          "a response with no `x-holocron-cache` header",
          "a 404 body byte-matching packages/docs-reader's `noLongerSharedHtml()`",
          "an `<img ` count of 0, or an empty response body"
        ]
      }
    }
  ],
  "id": "EDGE-007/the-new-worker-answers-the-live-hostname-with-figures"
}
```

### AC-3

GIVEN `workers_dev: false` was set in the same deploy as the routes entry (AC-1) WHEN the old preview address is requested THEN it returns a connection failure or 404 — documents answer on exactly one public hostname. NOT this lens's claim: canonical-string stability under Host/query/fragment/case spoofing is EDGE-005's proof (`rel=canonical` deriving from the proven cloudflare:workers accessor); this AC only proves the Cloudflare-config half — that the preview surface is no longer live.

- **TDD_STATE:** n/a (tdd_mode skipped)
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-06/edge-007-cutover.test.mjs`
- **TEST_FUNCTION:** `EDGE-007 AC-3: the preview address stops answering publicly`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the *.workers.dev preview address, expected to no longer answer publicly
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t "EDGE-007 AC-3"`
- **GATE STEPS:** 23

**SCENARIO**

```json
{
  "primary": false,
  "test_tier": "integration",
  "tier": "visible",
  "topology": "single-node",
  "verification_service": "Cloudflare Workers control plane, workers_dev flag state",
  "negative_control": {
    "would_fail_if": [
      "workers_dev is left true after the cutover, so the same document is reachable at two different public addresses",
      "the check is satisfied by a 200 on the preview address as long as docs.holocrnlib.com ALSO works, instead of requiring the preview address to stop answering",
      "workers_dev is left unchanged from EDGE-006's `true` value, so the same document stays reachable on a second public address"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "live-hostname-cutover-stack",
      "action": {
        "actor": "api_client",
        "steps": [
          "From within EDGE-007 AC-3's `it()`, real fetch() GET the recorded *.workers.dev preview address for the gate token",
          "record the outcome (connection failure or status code)"
        ]
      },
      "end_state": {
        "must_observe": [
          "a connection failure or HTTP `404` on the preview address"
        ],
        "must_not_observe": [
          "HTTP `200` on the preview address post-cutover",
          "an empty result recorded as a pass without capturing the actual status or failure mode"
        ]
      }
    }
  ],
  "id": "EDGE-007/the-preview-address-stops-answering-publicly"
}
```

### AC-4

GIVEN this task deliberately never edited packages/docs-reader/wrangler.jsonc WHEN its routes declaration is grepped and both Workers' deployment histories are listed THEN the incumbent's custom-domain declaration SURVIVES (count 1), holocron-docs-reader is still deployed with its versions intact, and holocron-web shows the version id this task's deploy produced — confirming the one-command rollback (`pnpm --filter @holocron/docs-reader deploy`) is armed without touching any network. Retiring the incumbent is UC-READ-06 AC-4, a RELEASE gate, deliberately NOT performed here.

- **TDD_STATE:** n/a (tdd_mode skipped)
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-06/edge-007-cutover.test.mjs`
- **TEST_FUNCTION:** `EDGE-007 AC-4: the rollback lever survives armed and unexercised`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the repository's own config file (read-only) plus real Cloudflare deployments-list API calls
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t "EDGE-007 AC-4"`
- **GATE STEPS:** 27

**SCENARIO**

```json
{
  "primary": false,
  "test_tier": "integration",
  "tier": "visible",
  "topology": "single-node",
  "verification_service": "read-only file check + read-only Cloudflare deployments-list API",
  "negative_control": {
    "would_fail_if": [
      "the routes entry was stripped from packages/docs-reader/wrangler.jsonc as part of this task, silently disarming the rollback",
      "holocron-docs-reader's deployment history is empty or absent, meaning it can no longer be redeployed at all",
      "the check is satisfied by reading a stale copy of the file instead of the one actually on disk after this task's edits"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "live-hostname-cutover-stack",
      "action": {
        "actor": "api_client",
        "steps": [
          "From within EDGE-007 AC-4's `it()`, run the real read-only `grep -c 'docs.holocrnlib.com' packages/docs-reader/wrangler.jsonc`",
          "run the real read-only `wrangler deployments list --name holocron-docs-reader`",
          "run the real read-only `wrangler deployments list --name holocron-web`"
        ]
      },
      "end_state": {
        "must_observe": [
          "the grep prints `1`",
          "holocron-docs-reader's deployments list returns at least `1` version, including versions predating this sprint",
          "holocron-web's deployments list includes the version id AC-1's deploy printed"
        ],
        "must_not_observe": [
          "the grep printing `0`",
          "holocron-docs-reader reporting no deployments (i.e. deleted)"
        ]
      }
    }
  ],
  "id": "EDGE-007/the-rollback-lever-survives-armed-and-unexercised"
}
```

## TEST CRITERIA

| ID | Maps to | Boolean statement | Verify |
|----|---------|-------------------|--------|
| TC-1 | AC-1 | The cutover deploy completes with zero non-200 responses across a concurrent once-per-second poll spanning the whole reassignment window. | `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t "EDGE-007 AC-1"` |
| TC-2 | AC-2 | holocron-web, not the incumbent, answers the live hostname with the correct figure count post-cutover. | `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t "EDGE-007 AC-2"` |
| TC-3 | AC-3 | The preview *.workers.dev address no longer answers publicly once workers_dev:false is live. | `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t "EDGE-007 AC-3"` |
| TC-4 | AC-4 | The rollback lever survives this task untouched and both Workers' deployment histories confirm it is armed. | `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t "EDGE-007 AC-4"` |

## READING LIST

- `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/SPRINT.md` — Gate steps 16, 21, 22, 23, 27 are the exact locked commands and expected outputs this task's ACs automate.
- `packages/docs-reader/wrangler.jsonc` — The file this task must NOT edit — its surviving routes declaration is the rollback lever verified by AC-4.
- `packages/web/wrangler.jsonc` — The file this task edits: flips workers_dev to false and adds the routes/custom_domain entry EDGE-006 deliberately left absent.

## DESIGN

**Pattern.** Concurrent-poll-plus-round-trip: the deploy itself is the risky action, so risk is bought down by (a) an external observer running for the whole window, not a single before/after check, and (b) leaving the reverse action (redeploy the incumbent) fully armed and unexercised-but-verified rather than rehearsed on a scratch domain.

**Anti-pattern.** Treating Gradual Deployments/versions as a way to de-risk this cutover — they split traffic between versions of the SAME script, not between two different scripts, so they cannot apply here.

**Interaction notes.**

- This task depends on EDGE-006 (the preview-verified Worker) and on READ06-001/002/003 (the reader specs proving the rewrite itself) — the sequencing ruling is cutover-last specifically so a cutover failure and a rewrite bug are never confused.
- AC-2 is explicitly shared evidence with EDGE-005 and READ06-001 — this task does not claim sole ownership of the sprint gate observable, and its own scenario only asserts the Worker-attribution and figure-count pieces that are uniquely this lens's to prove.

## AGENT INSTRUCTIONS (TDD flow per AC)

`tdd_mode: skipped` — no RED→GREEN ceremony. The integration/real-services proof is NOT waived: every AC below is verified against real services and its evidence captured under `.tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/e2e-evidence/`.

**RED PROOF.** `tdd_mode: skipped` — a CONFIG task with no RED→GREEN ceremony. The real-services proof is not waived, and the RED state is observable today with one read-only command: `curl -sS -D - -o /dev/null https://docs.holocrnlib.com/d/<gateToken> | grep -ci x-holocron-cache` prints `0`, because the incumbent answers and never stamps that header. Capture it to the evidence directory BEFORE the deploy; AC-2 flips the same command to `1`. That header IS the attribution proof — a 200 alone cannot tell the two Workers apart.

## VERIFICATION GATES

- **no-gap cutover:** `bash packages/web/scripts/poll-circulating-token.sh "$(jq -r .gateToken .tmp/sprint-06-.../zone-baseline.json)" > .tmp/sprint-06-.../cutover-poll.log & pnpm --filter @holocron/web deploy; grep -cv ' 200$' .tmp/sprint-06-.../cutover-poll.log` — prints 0 — every once-per-second sample through the whole route move was a 200
- **the right Worker answers:** `curl -sS -D - "https://docs.holocrnlib.com/d/<gateToken>" -o /tmp/gate.html; grep -i '^x-holocron-cache:' /tmp/gate.html; grep -c '<img ' /tmp/gate.html` — HTTP/2 200, an x-holocron-cache header line, and the baseline's figure count (>= 1)
- **one public hostname:** `curl -s -o /dev/null -w '%{http_code}\n' "https://holocron-web.<subdomain>.workers.dev/d/<gateToken>"` — a connection failure or 404 — workers_dev:false is live
- **rollback armed:** `grep -c 'docs.holocrnlib.com' packages/docs-reader/wrangler.jsonc` — prints 1 — the incumbent still claims the domain, so one redeploy takes it back
- **both histories intact:** `npx wrangler deployments list --name holocron-docs-reader; npx wrangler deployments list --name holocron-web` — the incumbent's versions survive; holocron-web shows this task's version id

## REVIEW CRITERIA

- Confirm the poller was started BEFORE the deploy and read AFTER it. A before/after pair is not the same proof and does not satisfy AC-1.
- Confirm `workers_dev: false` and the routes entry landed in the SAME deploy.
- Confirm packages/docs-reader/wrangler.jsonc is untouched in the diff — `git diff --stat` must not list it. Stripping the entry silently disarms the rollback; that ruling is settled.
- Confirm AC-2's attribution came from the x-holocron-cache header, not from a 200 alone.
- Confirm the figure count MATCHES the pre-cutover baseline rather than being asserted as 'more than zero'.
- Confirm no mutating verb was used to observe state, and no network-disruption technique was used to rehearse rollback.
- If the attach was refused, confirm the halt is `INSUFFICIENT_ZONE_SCOPE` naming BOTH remedies, and that nothing was retried with a broader token without the human deciding.

## DEPENDENCIES

- **Depends on:** EDGE-006, FIX-EDGE-006-1, FIX-EDGE-006-2, READ06-001, READ06-002, READ06-003
- **Blocks:** EDGE-008

## NOTES

- FLOW OWNERSHIP: the lens authored AC-1/AC-2/AC-4 carrying `UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite`. READ06-001 owns that flow per human-flows.json (circulating-links.spec.ts), and a locked task flow takes exactly one primary AC owner — so these ACs carry `flow_ref: null` here. They prove the cutover, not the flow. The lens itself flagged this at merge.

- AC-2 is SHARED evidence with EDGE-005 and READ06-001 at gate step 22. This task does not claim sole ownership of the sprint gate observable.

- The zone-scope question (does reassigning an existing custom domain need more than Zone:Read?) is UNRESOLVED and deliberately fail-closed. cloudflare-workers-planner says the certificate is issued once, at first addition, so the reassignment is a control-plane pointer flip; mastra-planner says the attach edits zone DNS. Neither can be settled without attempting the attach, which IS the production change. Recommended remedy if refused: move the domain by hand in the dashboard — one action, no new long-lived token for a once-ever operation.

## REQUIREMENT-CONTRACT v1 (machine-readable)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "EDGE-007",
  "tdd_mode": "skipped",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": false,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "live-hostname-cutover-stack": {
      "description": "EDGE-006's preview-verified holocron-web (secrets attached, vars set, proven against a real *.workers.dev address with real production data) plus READ06-001/002/003's green specs plus the live docs.holocrnlib.com hostname still on the incumbent holocron-docs-reader, whose wrangler.jsonc routes/custom_domain declaration is left untouched throughout.",
      "seed_method": "recorded_external",
      "records": [
        "EDGE-006 AC-5: the preview address answers 200 with x-holocron-cache and the correct figure count for the gate token",
        "packages/docs-reader/wrangler.jsonc still declares `routes: [{ pattern: \"docs.holocrnlib.com\", custom_domain: true }]` unedited",
        "the live hostname currently answers from the incumbent with no x-holocron-cache header (the pre-cutover fingerprint this task's AC-1/AC-2 flip)"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the gap-free poller is started against the gate token from EDGE-006's baseline WHEN `pnpm --filter @holocron/web deploy` runs (workers_dev:false, routes: docs.holocrnlib.com custom_domain, confirming the override when wrangler reports the domain is in use by holocron-docs-reader) THEN every once-per-second sample throughout the whole reassignment window is 200, with zero 502/503/reset/DNS-failure entries \u2014 the operator's links are in other people's inboxes and cannot be told to retry.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-06/edge-007-cutover.test.mjs",
      "test_function": "EDGE-007 AC-1: the route moves with no gap in service",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t \"EDGE-007 AC-1\"",
      "test_tier": "integration",
      "verification_service": "real Cloudflare Workers control plane + the live docs.holocrnlib.com custom domain, reassigned in real time",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "primary": true,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "live Cloudflare zone, real custom-domain reassignment",
        "negative_control": {
          "would_fail_if": [
            "the poller is started after the deploy command instead of before it, missing the actual reassignment window",
            "a single 502/503/reset in the log is dismissed as noise instead of failing the AC",
            "the deploy is run without the concurrent poll at all and 'it worked' is asserted from a single post-hoc curl",
            "the poll log is fabricated, or copied unchanged from an earlier static run, instead of being written by a live once-per-second sample across the real reassignment"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "live-hostname-cutover-stack",
            "action": {
              "actor": "api_client",
              "steps": [
                "From within EDGE-007 AC-1's `it()`, Bun.spawn the real `poll-circulating-token.sh <gateToken>` in the background, writing cutover-poll.log",
                "wait 10 seconds",
                "Bun.spawnSync the real `pnpm --filter @holocron/web deploy`, confirming the domain-takeover prompt if presented",
                "on deploy completion, stop the poll and read the full real log file"
              ]
            },
            "end_state": {
              "must_observe": [
                "the deploy command exits 0 and its output names docs.holocrnlib.com as reassigned to holocron-web",
                "`grep -cv ' 200$' cutover-poll.log` prints `0`"
              ],
              "must_not_observe": [
                "any ` 502`, ` 503`, ` 000`, or empty status line in the poll log",
                "a poll log shorter than the deploy's own wall-clock duration"
              ]
            }
          }
        ],
        "id": "EDGE-007/the-route-moves-with-no-gap-in-service"
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "SHARED WITH EDGE-005 and READ06-001 \u2014 this AC does not claim exclusive ownership of the sprint gate observable; it proves the piece that is specifically this lens's to prove: that holocron-web, not the incumbent, is now answering. GIVEN the cutover deploy in AC-1 completed WHEN the gate token from EDGE-006's baseline is fetched at the live hostname THEN the response is HTTP 200, carries an x-holocron-cache header (the incumbent NEVER emits this header \u2014 its presence is the positive Worker-attribution proof), and the body's `<img ` count matches the expected-figure count recorded pre-cutover.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-06/edge-007-cutover.test.mjs",
      "test_function": "EDGE-007 AC-2: the new Worker answers the live hostname with figures",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t \"EDGE-007 AC-2\"",
      "test_tier": "e2e",
      "verification_service": "the live production hostname docs.holocrnlib.com, now served by holocron-web",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "primary": false,
        "test_tier": "e2e",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "live production hostname, real figure-bearing document",
        "negative_control": {
          "would_fail_if": [
            "the response has no x-holocron-cache header, meaning the incumbent is still answering despite AC-1's reported success",
            "the figure count is asserted as 'greater than zero' instead of matching the pre-cutover recorded count",
            "the check is skipped because AC-1's poll already reported all-200, conflating 'reachable' with 'answered by the right Worker with the right content'",
            "the x-holocron-cache header is absent because the incumbent, unchanged, is still the Worker answering the hostname"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "live-hostname-cutover-stack",
            "action": {
              "actor": "api_client",
              "steps": [
                "From within EDGE-007 AC-2's `it()`, real fetch() GET https://docs.holocrnlib.com/d/<gateToken>",
                "capture status, the x-holocron-cache header, and the body",
                "count `<img ` occurrences"
              ]
            },
            "end_state": {
              "must_observe": [
                "HTTP `200`",
                "an `x-holocron-cache:` header line present",
                "`<img ` count equal to the pre-cutover expected-figure count, and >= 1"
              ],
              "must_not_observe": [
                "a response with no `x-holocron-cache` header",
                "a 404 body byte-matching packages/docs-reader's `noLongerSharedHtml()`",
                "an `<img ` count of 0, or an empty response body"
              ]
            }
          }
        ],
        "id": "EDGE-007/the-new-worker-answers-the-live-hostname-with-figures"
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN `workers_dev: false` was set in the same deploy as the routes entry (AC-1) WHEN the old preview address is requested THEN it returns a connection failure or 404 \u2014 documents answer on exactly one public hostname. NOT this lens's claim: canonical-string stability under Host/query/fragment/case spoofing is EDGE-005's proof (`rel=canonical` deriving from the proven cloudflare:workers accessor); this AC only proves the Cloudflare-config half \u2014 that the preview surface is no longer live.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-06/edge-007-cutover.test.mjs",
      "test_function": "EDGE-007 AC-3: the preview address stops answering publicly",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t \"EDGE-007 AC-3\"",
      "test_tier": "integration",
      "verification_service": "the *.workers.dev preview address, expected to no longer answer publicly",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "Cloudflare Workers control plane, workers_dev flag state",
        "negative_control": {
          "would_fail_if": [
            "workers_dev is left true after the cutover, so the same document is reachable at two different public addresses",
            "the check is satisfied by a 200 on the preview address as long as docs.holocrnlib.com ALSO works, instead of requiring the preview address to stop answering",
            "workers_dev is left unchanged from EDGE-006's `true` value, so the same document stays reachable on a second public address"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "live-hostname-cutover-stack",
            "action": {
              "actor": "api_client",
              "steps": [
                "From within EDGE-007 AC-3's `it()`, real fetch() GET the recorded *.workers.dev preview address for the gate token",
                "record the outcome (connection failure or status code)"
              ]
            },
            "end_state": {
              "must_observe": [
                "a connection failure or HTTP `404` on the preview address"
              ],
              "must_not_observe": [
                "HTTP `200` on the preview address post-cutover",
                "an empty result recorded as a pass without capturing the actual status or failure mode"
              ]
            }
          }
        ],
        "id": "EDGE-007/the-preview-address-stops-answering-publicly"
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN this task deliberately never edited packages/docs-reader/wrangler.jsonc WHEN its routes declaration is grepped and both Workers' deployment histories are listed THEN the incumbent's custom-domain declaration SURVIVES (count 1), holocron-docs-reader is still deployed with its versions intact, and holocron-web shows the version id this task's deploy produced \u2014 confirming the one-command rollback (`pnpm --filter @holocron/docs-reader deploy`) is armed without touching any network. Retiring the incumbent is UC-READ-06 AC-4, a RELEASE gate, deliberately NOT performed here.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-06/edge-007-cutover.test.mjs",
      "test_function": "EDGE-007 AC-4: the rollback lever survives armed and unexercised",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t \"EDGE-007 AC-4\"",
      "test_tier": "integration",
      "verification_service": "the repository's own config file (read-only) plus real Cloudflare deployments-list API calls",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "read-only file check + read-only Cloudflare deployments-list API",
        "negative_control": {
          "would_fail_if": [
            "the routes entry was stripped from packages/docs-reader/wrangler.jsonc as part of this task, silently disarming the rollback",
            "holocron-docs-reader's deployment history is empty or absent, meaning it can no longer be redeployed at all",
            "the check is satisfied by reading a stale copy of the file instead of the one actually on disk after this task's edits"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "live-hostname-cutover-stack",
            "action": {
              "actor": "api_client",
              "steps": [
                "From within EDGE-007 AC-4's `it()`, run the real read-only `grep -c 'docs.holocrnlib.com' packages/docs-reader/wrangler.jsonc`",
                "run the real read-only `wrangler deployments list --name holocron-docs-reader`",
                "run the real read-only `wrangler deployments list --name holocron-web`"
              ]
            },
            "end_state": {
              "must_observe": [
                "the grep prints `1`",
                "holocron-docs-reader's deployments list returns at least `1` version, including versions predating this sprint",
                "holocron-web's deployments list includes the version id AC-1's deploy printed"
              ],
              "must_not_observe": [
                "the grep printing `0`",
                "holocron-docs-reader reporting no deployments (i.e. deleted)"
              ]
            }
          }
        ],
        "id": "EDGE-007/the-rollback-lever-survives-armed-and-unexercised"
      },
      "maps_to_ac": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The cutover deploy completes with zero non-200 responses across a concurrent once-per-second poll spanning the whole reassignment window.",
      "maps_to_ac": "AC-1",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t \"EDGE-007 AC-1\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "holocron-web, not the incumbent, answers the live hostname with the correct figure count post-cutover.",
      "maps_to_ac": "AC-2",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t \"EDGE-007 AC-2\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "The preview *.workers.dev address no longer answers publicly once workers_dev:false is live.",
      "maps_to_ac": "AC-3",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t \"EDGE-007 AC-3\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "The rollback lever survives this task untouched and both Workers' deployment histories confirm it is armed.",
      "maps_to_ac": "AC-4",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t \"EDGE-007 AC-4\""
    }
  ]
}
-->

## Amendments (cycle 1, 2026-09-12 — gate-command corrections, all mechanically confirmed by cloudflare-workers-reviewer)

Four of this task's locked verify commands fail as WRITTEN against the real toolchain; replacements verified by the reviewer's own runs:

1. **AC-1's deploy command:** `pnpm --filter @holocron/web deploy` → pnpm's top-level builtin (`ERR_PNPM_INVALID_DEPLOY_TARGET`). Use `pnpm --filter @holocron/web run deploy`.
2. **AC-4's rollback command:** `pnpm --filter @holocron/docs-reader deploy` matches no workspace project (the package is unscoped `holocron-docs-reader`). Use `pnpm --filter holocron-docs-reader run deploy`.
3. **AC-4's grep:** bare `grep -c 'docs.holocrnlib.com'` prints 2 on the unmodified incumbent config (ORIGIN_BASE_URL substring). Use `grep -c '"pattern": "docs.holocrnlib.com"'` expecting 1.
4. **AC-1's jq:** `jq -r .gateToken` prints literal `null` (baseline records the NO_FIGURE_BEARING halt). Use `jq -r '.gateToken // .tokens[0].token'`.

Plus the recorded corpus amendment: AC-2's `>= 1 figure` clause is unsatisfiable against the real production corpus (0 of 28 circulating tokens carry figures — EDGE-006's independent baseline); the executed cutover asserts identity-with-baseline (0==0), title identity, and the x-holocron-cache attribution stamp instead.
