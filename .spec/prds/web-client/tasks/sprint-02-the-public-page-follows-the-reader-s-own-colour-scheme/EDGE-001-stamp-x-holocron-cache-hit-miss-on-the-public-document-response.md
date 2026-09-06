# Task EDGE-001: Stamp x-holocron-cache: HIT|MISS on the public document boundary
> Status: ✅ Completed
> Commit: 338261f8 (reviewed APPROVED cycle; merged to main)
> Cycle: 1
> Updated: 2026-09-04T22:23:38Z
> Sprint: [Sprint 02](./SPRINT.md)

## What this does

A GET of /d/<token> that filled the cache answers `x-holocron-cache: MISS`; a GET served from caches.default answers `x-holocron-cache: HIT`; the bytes stored in the cache carry neither; a 502 from a downed origin carries neither; and every header invariant sprint 01 pinned — the exact Cache-Control pair, zero Set-Cookie, zero Vary — reads exactly as it did before.

## Why

Make the edge cache state of the public document boundary readable from the response itself, so that 'this response came from a cold cache' is something a client OBSERVES rather than something the harness merely ARRANGES.

## How to verify

`node packages/web/scripts/verify-public-cache.mjs --case cache-state-observable`

## Scope

- packages/web/proxy.ts (MODIFY)
- packages/web/scripts/verify-public-cache.mjs (MODIFY)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 02](./SPRINT.md)
> Status: Backlog
> Assignee: `cloudflare-workers-implementer`
> Priority: P0
> Points: 2
> Wave: A
> Task type: FEATURE
> Proposed by: `cloudflare-workers-planner`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Critical constraints

- **MUST:** Stamp HIT by rebuilding the cached response: `const h = new Headers(cached.headers); h.set('x-holocron-cache','HIT'); return new Response(cached.body, { status: cached.status, statusText: cached.statusText, headers: h });`
- **MUST:** Stamp MISS on the fill-path response only after `cache.put(…, response.clone())` has been given a copy WITHOUT the header — or build the clean response, clone it for the put, then rebuild the returned copy with the header.
- **MUST:** Leave `finalizeDocumentResponse` in worker/index.ts alone: it does `new Headers(response.headers)` and only deletes vary/cdn-stamp, so the new header already survives to the client. Editing it is out of scope and out of write_allowed.
- **MUST:** UNIT_TEST_JUSTIFIED does NOT apply here. Every acceptance criterion on this task is proved by a real command against the real wrangler-local workerd and the real platform origin. The `test_tier: "unit"` field on the AC blocks is a tooling sentinel, not a description of the testing — see notes.
- **NEVER:** Never add a PURGE, DELETE or any other state-mutating verb to /d/:token. That was proposed, argued and rejected in fusion: it puts a mutating verb on the boundary SEC-001 spent a whole task hardening, gated by nothing but an environment variable. The matcher's 'NEVER widen this' comment stands.
- **NEVER:** Never widen `config.matcher` beyond `['/d/:token']`, and never convert it to a negative lookahead (08-technical-risks.md risk 15).
- **NEVER:** Never lengthen or shorten PUBLIC_CACHE_CONTROL without updating EDGE-003's TTL deadline in the same commit.
- **NEVER:** Never stamp the header on the 3xx pass-through branch or the transient-failure branch.
- **STRICTLY:** HEAD IS A TRAP. `isPublicDocumentRequest` requires `request.method === 'GET'`, so a HEAD request skips the whole boundary and receives NO x-holocron-cache header. Every probe — in the verifier, in the gate steps, in EDGE-003 — uses `curl -si` (GET with headers shown), never `curl -sI` (HEAD). This burned the planning pass and will burn the implementation pass.
- **STRICTLY:** THE waitUntil RACE IS REAL. `cache.put` runs inside `event.waitUntil`, so a request issued immediately after a MISS can still read MISS. The verifier's HIT assertion must allow a short settle (one retry after ~1s) before failing, and must fail on a persistent MISS rather than looping.

## Specification

**Objective:** Make the edge cache state of the public document boundary readable from the response itself, so that 'this response came from a cold cache' is something a client OBSERVES rather than something the harness merely ARRANGES.

**Success state:** A GET of /d/<token> that filled the cache answers `x-holocron-cache: MISS`; a GET served from caches.default answers `x-holocron-cache: HIT`; the bytes stored in the cache carry neither; a 502 from a downed origin carries neither; and every header invariant sprint 01 pinned — the exact Cache-Control pair, zero Set-Cookie, zero Vary — reads exactly as it did before.

## Done when

- [ ] AC-1: GIVEN the built Worker is serving on 127.0.0.1:8788 with the persisted Cache API cleared at boot and no entry for share-e2e-figures WHEN a GET is issued for /d/share-e2e-figures THEN the response is 200 and carries `x-holocron-cache: MISS`
- [ ] AC-2: GIVEN the same Worker, with /d/share-e2e-figures already fetched once and its cache fill settled WHEN the same GET is repeated inside the 60-second TTL THEN the response is 200 and carries `x-holocron-cache: HIT`, and the entry stored in caches.default carries no x-holocron-cache header of its own
- [ ] AC-3: GIVEN the header change is landed WHEN the sprint 01 header invariants are re-measured on the same route THEN the exact Cache-Control pair, zero Set-Cookie and zero Vary all read exactly as they did before, x-holocron-cache appears in no Vary list, and the cache key is still pathname-only
- [ ] AC-4: GIVEN the built Worker is serving and the platform origin is stopped WHEN a GET is issued for /d/share-e2e-figures THEN the response is 502 with `cache-control: no-store`, carries no x-holocron-cache header, and never enters the cache
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Acceptance criteria

### AC-1: A cache fill answers MISS

- **GIVEN:** the built Worker is serving on 127.0.0.1:8788 with the persisted Cache API cleared at boot and no entry for share-e2e-figures
- **WHEN:** a GET is issued for /d/share-e2e-figures
- **THEN:** the response is 200 and carries `x-holocron-cache: MISS`
- **TEST_TIER:** `unit`
- **VERIFICATION_SERVICE:** wrangler-local workerd on 127.0.0.1:8788 + platform origin on 127.0.0.1:4111 + seeded Postgres
- **TDD_STATE:** `red`
- **TIER NOTE:** Tooling sentinel only — flow_coverage_check.py admits exactly two AC shapes and this task owns no locked flow. The real proof is TC-1, a real command against the real workerd. See notes.

#### Scenario contract

```json
{
  "id": "EDGE-001-AC-1",
  "primary": false,
  "tier": "visible",
  "test_tier": "unit",
  "verification_service": "wrangler-local workerd on 127.0.0.1:8788 + platform origin on 127.0.0.1:4111 + seeded Postgres",
  "topology": "curl -> wrangler-local workerd (127.0.0.1:8788) -> proxy.ts caches.default fill path -> platform origin (127.0.0.1:4111) -> Postgres",
  "negative_control": {
    "would_fail_if": [
      "the header is a static hardcoded string set unconditionally, so a stub boundary that never consults caches.default reports the same value on the fill path and the hit path",
      "the header is stamped by next.config headers() rather than derived from the boundary's own cache decision, making it a static config echo that reflects an empty relationship to the Cache API",
      "caches.default is unavailable and the boundary degrades to a mock no-op cache, so MISS is reported forever and the value carries no information"
    ]
  },
  "evidence": {
    "artifact_type": "file_artifact",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "booted-worker-seeded-figures",
      "action": {
        "actor": "system",
        "steps": [
          "Issue `curl -si http://127.0.0.1:8788/d/share-e2e-figures` as the first GET for that path since the Worker booted with its persisted cache cleared"
        ]
      },
      "end_state": {
        "must_observe": [
          "HTTP status `200`",
          "exactly `1` response header line matching `^x-holocron-cache:` and its value is `MISS`",
          "`cache-control: public, max-age=60, s-maxage=60`",
          "`cloudflare-cdn-cache-control: max-age=60`",
          "the body contains exactly `10` occurrences of `<img` (the composition sprint 01 gate step 24 pinned for share-e2e-figures)"
        ],
        "must_not_observe": [
          "`x-holocron-cache: HIT` on the first request after boot",
          "`0` header lines matching `^x-holocron-cache:` (the header absent entirely, which is the start state before this task lands)",
          "an empty response body (`content-length: 0`)",
          "`0` occurrences of `<img`",
          "any `set-cookie` header (the count of matching lines must be `0`)",
          "any `vary` header (the count of matching lines must be `0`)"
        ]
      }
    }
  ]
}
```

### AC-2: A cache hit answers HIT, and the stored bytes claim nothing

- **GIVEN:** the same Worker, with /d/share-e2e-figures already fetched once and its cache fill settled
- **WHEN:** the same GET is repeated inside the 60-second TTL
- **THEN:** the response is 200 and carries `x-holocron-cache: HIT`, and the entry stored in caches.default carries no x-holocron-cache header of its own
- **TEST_TIER:** `unit`
- **VERIFICATION_SERVICE:** wrangler-local workerd on 127.0.0.1:8788 + platform origin on 127.0.0.1:4111 + seeded Postgres
- **TDD_STATE:** `red`
- **TIER NOTE:** Tooling sentinel only — see AC-1.

#### Scenario contract

```json
{
  "id": "EDGE-001-AC-2",
  "primary": false,
  "tier": "visible",
  "test_tier": "unit",
  "verification_service": "wrangler-local workerd on 127.0.0.1:8788 + platform origin on 127.0.0.1:4111 + seeded Postgres",
  "topology": "curl -> wrangler-local workerd (127.0.0.1:8788) -> proxy.ts caches.default match path (no origin subrequest on the hit)",
  "negative_control": {
    "would_fail_if": [
      "the hit path returns the stored Response verbatim, so the cached copy is served as a static byte-for-byte replay with no cache-state header and a hit is indistinguishable from a fill \u2014 the exact defect this task closes",
      "the fill path stores the response WITH `x-holocron-cache: MISS`, so the cache holds a stale static claim and a hit serves MISS out of storage",
      "caches.default is a mock or unavailable no-op, so the second request re-renders and the two bodies differ instead of matching"
    ]
  },
  "evidence": {
    "artifact_type": "file_artifact",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "booted-worker-seeded-figures",
      "action": {
        "actor": "system",
        "steps": [
          "Issue `curl -si http://127.0.0.1:8788/d/share-e2e-figures` once to fill the cache and record the body's SHA-256 and its `content-length`",
          "Sleep 1 second so the `event.waitUntil` cache.put settles",
          "Issue the identical GET a second time inside the 60-second TTL and record the same two values"
        ]
      },
      "end_state": {
        "must_observe": [
          "the second response carries exactly `1` line matching `^x-holocron-cache:` and its value is `HIT`",
          "the SHA-256 of the second response body equals the SHA-256 of the first response body",
          "the `content-length` of the second response equals the `content-length` of the first response, and both are greater than `0`",
          "both bodies contain exactly `10` occurrences of `<img`",
          "`cache-control: public, max-age=60, s-maxage=60` unchanged on the hit"
        ],
        "must_not_observe": [
          "`x-holocron-cache: MISS` on the second request after the settle",
          "`2` lines matching `^x-holocron-cache:` on one response, which would mean the stored copy carried a claim and the boundary appended a second",
          "a differing SHA-256 between the two bodies",
          "an empty second body (`content-length: 0`)",
          "`0` occurrences of `<img` in either body"
        ]
      }
    }
  ]
}
```

### AC-3: Nothing else about the response moves

- **GIVEN:** the header change is landed
- **WHEN:** the sprint 01 header invariants are re-measured on the same route
- **THEN:** the exact Cache-Control pair, zero Set-Cookie and zero Vary all read exactly as they did before, x-holocron-cache appears in no Vary list, and the cache key is still pathname-only
- **TEST_TIER:** `unit`
- **VERIFICATION_SERVICE:** wrangler-local workerd on 127.0.0.1:8788 + platform origin on 127.0.0.1:4111 + seeded Postgres
- **TDD_STATE:** `red`
- **TIER NOTE:** Tooling sentinel only — see AC-1.

#### Scenario contract

```json
{
  "id": "EDGE-001-AC-3",
  "primary": false,
  "tier": "visible",
  "test_tier": "unit",
  "verification_service": "wrangler-local workerd on 127.0.0.1:8788 + platform origin on 127.0.0.1:4111 + seeded Postgres",
  "topology": "curl -> wrangler-local workerd (127.0.0.1:8788) -> proxy.ts boundary -> worker/index.ts finalizeDocumentResponse -> client",
  "negative_control": {
    "would_fail_if": [
      "the implementer adds x-holocron-cache to a Vary list to be 'correct about content negotiation', fragmenting one identity-free document into per-request cache entries and breaking sprint 01 gate step 23's pinned `0`",
      "the implementer folds the header into cacheKeyRequest(), so the pathname-only key becomes header-dependent and every request looks like an empty cache",
      "the assertion is made against a static fixture of expected headers rather than a live response from the running workerd, in which case a stubbed header table would satisfy it"
    ]
  },
  "evidence": {
    "artifact_type": "file_artifact",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "booted-worker-seeded-figures",
      "action": {
        "actor": "system",
        "steps": [
          "Issue `curl -si http://127.0.0.1:8788/d/share-e2e-figures` and count the identity and cache-partition header lines"
        ]
      },
      "end_state": {
        "must_observe": [
          "`curl -si http://127.0.0.1:8788/d/share-e2e-figures | grep -ci -e '^set-cookie' -e '^vary'` prints `0`",
          "exactly `1` line matching `^x-holocron-cache:`",
          "`cache-control: public, max-age=60, s-maxage=60` character-for-character",
          "`cloudflare-cdn-cache-control: max-age=60` character-for-character"
        ],
        "must_not_observe": [
          "a `vary` header naming x-holocron-cache (the count of `^vary` lines must remain `0`, not merely empty of that token)",
          "any `set-cookie` header (`0` matching lines)",
          "a max-age or s-maxage value other than `60`",
          "`0` lines matching `^x-holocron-cache:`, which would mean the header was dropped by finalizeDocumentResponse"
        ]
      }
    }
  ]
}
```

### AC-4: A transient failure carries no cache-state claim

- **GIVEN:** the built Worker is serving and the platform origin is stopped
- **WHEN:** a GET is issued for /d/share-e2e-figures
- **THEN:** the response is 502 with `cache-control: no-store`, carries no x-holocron-cache header, and never enters the cache
- **TEST_TIER:** `unit`
- **VERIFICATION_SERVICE:** wrangler-local workerd on 127.0.0.1:8788 with the platform origin deliberately down
- **TDD_STATE:** `red`
- **TIER NOTE:** Tooling sentinel only — see AC-1.

#### Scenario contract

```json
{
  "id": "EDGE-001-AC-4",
  "primary": false,
  "tier": "visible",
  "test_tier": "unit",
  "verification_service": "wrangler-local workerd on 127.0.0.1:8788 with the platform origin deliberately stopped",
  "topology": "curl -> wrangler-local workerd (127.0.0.1:8788) -> proxy.ts transient-failure branch; the platform origin on 127.0.0.1:4111 is disconnected and its TCP port refuses",
  "negative_control": {
    "would_fail_if": [
      "the header is stamped once at the top of the proxy for every response instead of on the two cacheable branches, so a disconnected origin's 502 advertises a cache state it never had",
      "the outage response is a static error-boundary 200 that the boundary then caches, so a stubbed shell is stored as a valid public document",
      "the origin is not genuinely disconnected \u2014 anything answering on 127.0.0.1:4111 makes this case a mock of an outage rather than an outage, and the verifier probes the port and refuses to pass if so"
    ]
  },
  "evidence": {
    "artifact_type": "file_artifact",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "booted-worker-origin-down",
      "action": {
        "actor": "system",
        "steps": [
          "Probe 127.0.0.1:4111 and confirm the connection is refused",
          "Issue `curl -si http://127.0.0.1:8788/d/share-e2e-figures` twice"
        ]
      },
      "end_state": {
        "must_observe": [
          "HTTP status `502` on both requests",
          "`cache-control: no-store` on both",
          "exactly `0` lines matching `^x-holocron-cache:` on both responses",
          "exactly `0` lines matching `^cloudflare-cdn-cache-control:` on both responses",
          "a non-empty error body (`content-length` greater than `0`) on both"
        ],
        "must_not_observe": [
          "`x-holocron-cache: MISS` on a 502, which would claim the outage participated in caching",
          "`x-holocron-cache: HIT` on the second 502, which would mean the outage was cached",
          "an empty body (`content-length: 0`) on either response",
          "HTTP status `200` on either request"
        ]
      }
    }
  ]
}
```

## Test criteria

| ID | Statement | Maps to | Verify |
|---|---|---|---|
| TC-1 | `node packages/web/scripts/verify-public-cache.mjs --case cache-state-observable` exits 0 against the real wrangler-local workerd, proving MISS on the fill, HIT on the settled repeat, and no x-holocron-cache header inside the stored entry. | AC-1, AC-2 | `node packages/web/scripts/verify-public-cache.mjs --case cache-state-observable` |
| TC-2 | `node packages/web/scripts/verify-public-cache.mjs --case document-200` and `--case public-privacy` both still exit 0, proving the sprint 01 header invariants are untouched. | AC-3 | `node packages/web/scripts/verify-public-cache.mjs --case document-200 && node packages/web/scripts/verify-public-cache.mjs --case public-privacy` |
| TC-3 | `node packages/web/scripts/verify-public-cache.mjs --case origin-502-and-public-matcher` exits 0 with the origin down, and the 502 carries zero x-holocron-cache lines. | AC-4 | `node packages/web/scripts/verify-public-cache.mjs --case origin-502-and-public-matcher` |
| TC-4 | Sprint 01 gate step 23 still reads 0: `curl -si http://127.0.0.1:8788/d/share-e2e-figures | grep -ci -e '^set-cookie' -e '^vary'` prints 0. | AC-3 | `curl -si http://127.0.0.1:8788/d/share-e2e-figures | grep -ci -e '^set-cookie' -e '^vary'` |

## Reading list

- packages/web/proxy.ts — the whole file, especially cacheKeyRequest(), isPublicDocumentRequest(), and the three return branches (hit, cacheable fill, transient failure)
- packages/web/worker/document-response.ts:70-87 — finalizeDocumentResponse copies all headers and only deletes vary/cdn-stamp, so the new header survives without editing this file
- packages/web/scripts/verify-public-cache.mjs — the four existing cases and the stack contract in its header comment; the new case follows the same shape
- .spec/prds/web-client/tasks/sprint-01-.../WEB-007-cache-and-privacy-headers-proxy-ts-positive-allowlist-matcher.md — the invariants this task must not move
- .spec/prds/web-client/10-technical-requirements/10-routing.md — the Route contract table's /d/[token] row

## Guardrails

**WRITE-ALLOWED**

- packages/web/proxy.ts (MODIFY)
- packages/web/scripts/verify-public-cache.mjs (MODIFY)

**WRITE-PROHIBITED**

- packages/web/worker/index.ts and packages/web/worker/document-response.ts — the header survives finalize untouched; editing them is scope creep into a file another sprint hardened
- packages/web/next.config.ts — this header is a boundary decision, not a static config header
- packages/web/playwright.config.ts — owned by the journey task this sprint
- packages/web/e2e/** — owned by EDGE-003 and the web lens
- .spec/e2e-policy/** — owned by the design lens

## Design

- **Approach:** Three touch points inside proxy.ts's existing branch structure. (1) The hit branch rebuilds the cached Response with `x-holocron-cache: HIT`. (2) The cacheable-fill branch builds the clean response, hands `response.clone()` to cache.put, then returns a rebuilt copy carrying `x-holocron-cache: MISS`. (3) The 3xx and transient branches are untouched. A single exported constant `CACHE_STATE_HEADER = 'x-holocron-cache'` keeps the wire name in one place, matching how INNER_RENDER_HEADER is already handled in this file.
- **Rejected Alternatives:** A PURGE /d/:token route — argued and rejected in fusion. A state-mutating verb on the boundary SEC-001 hardened, gated by one environment variable, to buy a coldness a two-second Worker restart already gives.
- **Rejected Alternatives:** Reusing Cloudflare's own cf-cache-status — that header is produced by the Cloudflare edge in production, not by wrangler-local workerd, so it would be absent in exactly the environment the locked flow runs in.
- **Rejected Alternatives:** Storing the response with MISS and rewriting to HIT on read — identical work, worse failure mode (a stale MISS served from cache by any future path that skips the rewrite).

## Boundary contracts

- BOTH paths are stamped or neither is meaningful: HIT on the response returned from cache.match, MISS on the response built by the fill path. A boundary that stamps only MISS is indistinguishable, to EDGE-003's TTL-wait loop, from a boundary that stopped emitting the header at all — the loop would read 'no HIT' as 'cold' and measure a warm replay.
- The stored bytes carry NO cache-state claim: put the clean response into caches.default and stamp the header on the returned copy only. Storing MISS and rewriting it to HIT on read is the same work with a worse failure mode — a stale MISS served straight out of the cache by any future code path that skips the rewrite.
- x-holocron-cache MUST NOT be added to any Vary list and MUST NOT enter cacheKeyRequest(). The cache key stays pathname-only (`/__public-cache${pathname}`) and the response stays identity-free. Sprint 01 gate step 23 pins `curl -si … | grep -ci -e '^set-cookie' -e '^vary'` at 0 and that number does not move.
- PUBLIC_CACHE_CONTROL's 60 seconds is now LOAD-BEARING for a locked flow. EDGE-003 waits out the remaining TTL against a 65-second deadline; lengthening max-age/s-maxage silently converts a passing flow into a deadline failure that reads as a product bug. Any change to that constant requires changing EDGE-003's deadline in the same commit.
- The transient-failure class (origin outage, 5xx, cache-control: no-store) carries NO x-holocron-cache header. Absence is the signal that the response never participated in caching, and it must not be confused with MISS.

## Evidence gates

- Real-service gate: TC-1..TC-4 all run against the wrangler-local workerd on 127.0.0.1:8788 and the real platform origin on 127.0.0.1:4111 with seeded Postgres. verify-public-cache.mjs already refuses to pass if the process on the port is not a workerd under wrangler, and refuses the outage case if anything answers on the origin port. There is no mocked Cache API anywhere in this task.
- Regression gate: `pnpm e2e:web` from a clean checkout exits 0 with 0 failed and 0 skipped, proving the header broke none of sprint 01's landed specs.
- Non-regression on the pinned invariant: sprint 01 gate step 23's grep count still prints 0.
- RED proof: capture TC-1 failing before the change — the first and second GET both report no x-holocron-cache header at all, which is the observable defect this task closes.

## Review criteria

- Every AC has real RED evidence and independently reproducible GREEN evidence.
- Tests exercise the named real service and fail if that integration breaks.
- No core behavior is mocked, stubbed, skipped, or replaced with test-only instrumentation.
- The implementation stays within WRITE-ALLOWED and preserves every critical constraint.
- The reviewer records `APPROVED` or actionable `NEEDS_FIXES` findings tied to evidence.

## Dependencies

### Depends on

- none

### Blocks

- EDGE-003

## Notes

RULING ON THE TOOLING CONSTRAINT — option (b). `unit` would be dishonest as a description, and I will not write it as one. There is no pure logic here to unit-test: the derivation is `cached ? 'HIT' : 'MISS'`, and a unit assertion over that would be a tautology dressed as coverage — exactly the reward-hacking the project's testing hierarchy exists to stop. All four criteria are proved by real commands against the real wrangler-local workerd and the real platform origin, recorded at `type: "integration"` in test_criteria and restated in verification_gates. The `test_tier: "unit"` field on each AC block is present ONLY as flow_coverage_check.py's not-flow-bound sentinel — the checker admits exactly two shapes and this task, correctly, owns no locked flow. Every AC carries a `test_tier_note` saying so at its own site, so nobody reading one criterion in isolation is misled. I am NOT recording this as a blocker (option c): the proof is real, present and runnable, and halting a promoted sprint over a vocabulary gap would be disproportionate. But the gap is real and should be fixed upstream — the checker needs a third admitted shape, `test_tier: "integration"` with `flow_ref: null`, for behaviour that is genuinely integration-proved but owns no locked flow. Until it exists, every non-flow-owning task in this repo will be pushed to mislabel real integration work as unit work, which is a slow-acting incentive to actually write unit tests instead. Worth filing.

### PRD references

- .spec/prds/web-client/10-technical-requirements/10-routing.md (Route contract: /d/[token] cache posture)
- .spec/prds/web-client/10-technical-requirements/01-architecture-posture.md (stance 4: the public reader owns its own cache headers)
- .spec/prds/web-client/06-uc-read.md (UC-READ-02 AC-5; UC-READ-05 AC-4)
- .spec/prds/web-client/11-e2e-testing-criteria.md (T-READ-010; forward-looking T-READ-022, T-READ-029)

### Capabilities

- CAP-AUTH-02

### Coding standards

- No global mutable state — the header value is derived per-request from the branch taken, never cached in a module variable.
- One exported wire constant for the header name, mirroring INNER_RENDER_HEADER's existing treatment in this file.
- Comment the two traps at their site: the HEAD/GET asymmetry and the waitUntil settle. Future readers will hit both.

</details>

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "EDGE-001",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "booted-worker-seeded-figures": {
      "description": "The vinext Worker built and served by wrangler-local on 127.0.0.1:8788 with the real platform origin on 127.0.0.1:4111 and Postgres seeded with share-e2e-figures; the persisted Cache API directory cleared before boot.",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --reset` writes 17 public documents including share-e2e-figures",
        "`pnpm e2e:web` clears packages/web/.wrangler/state/v3/cache (harness.mjs:695-703) and then boots `pnpm --filter @holocron/web build:worker` + `dev:worker`",
        "no cache entry exists for `/__public-cache/d/share-e2e-figures` at boot"
      ]
    },
    "booted-worker-origin-down": {
      "description": "The same built Worker on 127.0.0.1:8788 with NOTHING listening on 127.0.0.1:4111 \u2014 the verifier probes the origin port first and refuses to pass if anything answers.",
      "seed_method": "cli",
      "records": [
        "`pnpm --filter @holocron/web dev:worker` is serving",
        "the platform origin process is stopped; a TCP probe of 127.0.0.1:4111 is refused"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the built Worker is serving on 127.0.0.1:8788 with the persisted Cache API cleared at boot and no entry for share-e2e-figures WHEN a GET is issued for /d/share-e2e-figures THEN the response is 200 and carries `x-holocron-cache: MISS`",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null,
      "verification_service": "wrangler-local workerd on 127.0.0.1:8788 + platform origin on 127.0.0.1:4111 + seeded Postgres",
      "scenario": {
        "id": "EDGE-001-AC-1",
        "primary": false,
        "tier": "visible",
        "test_tier": "unit",
        "verification_service": "wrangler-local workerd on 127.0.0.1:8788 + platform origin on 127.0.0.1:4111 + seeded Postgres",
        "topology": "curl -> wrangler-local workerd (127.0.0.1:8788) -> proxy.ts caches.default fill path -> platform origin (127.0.0.1:4111) -> Postgres",
        "negative_control": {
          "would_fail_if": [
            "the header is a static hardcoded string set unconditionally, so a stub boundary that never consults caches.default reports the same value on the fill path and the hit path",
            "the header is stamped by next.config headers() rather than derived from the boundary's own cache decision, making it a static config echo that reflects an empty relationship to the Cache API",
            "caches.default is unavailable and the boundary degrades to a mock no-op cache, so MISS is reported forever and the value carries no information"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "booted-worker-seeded-figures",
            "action": {
              "actor": "system",
              "steps": [
                "Issue `curl -si http://127.0.0.1:8788/d/share-e2e-figures` as the first GET for that path since the Worker booted with its persisted cache cleared"
              ]
            },
            "end_state": {
              "must_observe": [
                "HTTP status `200`",
                "exactly `1` response header line matching `^x-holocron-cache:` and its value is `MISS`",
                "`cache-control: public, max-age=60, s-maxage=60`",
                "`cloudflare-cdn-cache-control: max-age=60`",
                "the body contains exactly `10` occurrences of `<img` (the composition sprint 01 gate step 24 pinned for share-e2e-figures)"
              ],
              "must_not_observe": [
                "`x-holocron-cache: HIT` on the first request after boot",
                "`0` header lines matching `^x-holocron-cache:` (the header absent entirely, which is the start state before this task lands)",
                "an empty response body (`content-length: 0`)",
                "`0` occurrences of `<img`",
                "any `set-cookie` header (the count of matching lines must be `0`)",
                "any `vary` header (the count of matching lines must be `0`)"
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
      "description": "GIVEN the same Worker, with /d/share-e2e-figures already fetched once and its cache fill settled WHEN the same GET is repeated inside the 60-second TTL THEN the response is 200 and carries `x-holocron-cache: HIT`, and the entry stored in caches.default carries no x-holocron-cache header of its own",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null,
      "verification_service": "wrangler-local workerd on 127.0.0.1:8788 + platform origin on 127.0.0.1:4111 + seeded Postgres",
      "scenario": {
        "id": "EDGE-001-AC-2",
        "primary": false,
        "tier": "visible",
        "test_tier": "unit",
        "verification_service": "wrangler-local workerd on 127.0.0.1:8788 + platform origin on 127.0.0.1:4111 + seeded Postgres",
        "topology": "curl -> wrangler-local workerd (127.0.0.1:8788) -> proxy.ts caches.default match path (no origin subrequest on the hit)",
        "negative_control": {
          "would_fail_if": [
            "the hit path returns the stored Response verbatim, so the cached copy is served as a static byte-for-byte replay with no cache-state header and a hit is indistinguishable from a fill \u2014 the exact defect this task closes",
            "the fill path stores the response WITH `x-holocron-cache: MISS`, so the cache holds a stale static claim and a hit serves MISS out of storage",
            "caches.default is a mock or unavailable no-op, so the second request re-renders and the two bodies differ instead of matching"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "booted-worker-seeded-figures",
            "action": {
              "actor": "system",
              "steps": [
                "Issue `curl -si http://127.0.0.1:8788/d/share-e2e-figures` once to fill the cache and record the body's SHA-256 and its `content-length`",
                "Sleep 1 second so the `event.waitUntil` cache.put settles",
                "Issue the identical GET a second time inside the 60-second TTL and record the same two values"
              ]
            },
            "end_state": {
              "must_observe": [
                "the second response carries exactly `1` line matching `^x-holocron-cache:` and its value is `HIT`",
                "the SHA-256 of the second response body equals the SHA-256 of the first response body",
                "the `content-length` of the second response equals the `content-length` of the first response, and both are greater than `0`",
                "both bodies contain exactly `10` occurrences of `<img`",
                "`cache-control: public, max-age=60, s-maxage=60` unchanged on the hit"
              ],
              "must_not_observe": [
                "`x-holocron-cache: MISS` on the second request after the settle",
                "`2` lines matching `^x-holocron-cache:` on one response, which would mean the stored copy carried a claim and the boundary appended a second",
                "a differing SHA-256 between the two bodies",
                "an empty second body (`content-length: 0`)",
                "`0` occurrences of `<img` in either body"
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
      "description": "GIVEN the header change is landed WHEN the sprint 01 header invariants are re-measured on the same route THEN the exact Cache-Control pair, zero Set-Cookie and zero Vary all read exactly as they did before, x-holocron-cache appears in no Vary list, and the cache key is still pathname-only",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null,
      "verification_service": "wrangler-local workerd on 127.0.0.1:8788 + platform origin on 127.0.0.1:4111 + seeded Postgres",
      "scenario": {
        "id": "EDGE-001-AC-3",
        "primary": false,
        "tier": "visible",
        "test_tier": "unit",
        "verification_service": "wrangler-local workerd on 127.0.0.1:8788 + platform origin on 127.0.0.1:4111 + seeded Postgres",
        "topology": "curl -> wrangler-local workerd (127.0.0.1:8788) -> proxy.ts boundary -> worker/index.ts finalizeDocumentResponse -> client",
        "negative_control": {
          "would_fail_if": [
            "the implementer adds x-holocron-cache to a Vary list to be 'correct about content negotiation', fragmenting one identity-free document into per-request cache entries and breaking sprint 01 gate step 23's pinned `0`",
            "the implementer folds the header into cacheKeyRequest(), so the pathname-only key becomes header-dependent and every request looks like an empty cache",
            "the assertion is made against a static fixture of expected headers rather than a live response from the running workerd, in which case a stubbed header table would satisfy it"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "booted-worker-seeded-figures",
            "action": {
              "actor": "system",
              "steps": [
                "Issue `curl -si http://127.0.0.1:8788/d/share-e2e-figures` and count the identity and cache-partition header lines"
              ]
            },
            "end_state": {
              "must_observe": [
                "`curl -si http://127.0.0.1:8788/d/share-e2e-figures | grep -ci -e '^set-cookie' -e '^vary'` prints `0`",
                "exactly `1` line matching `^x-holocron-cache:`",
                "`cache-control: public, max-age=60, s-maxage=60` character-for-character",
                "`cloudflare-cdn-cache-control: max-age=60` character-for-character"
              ],
              "must_not_observe": [
                "a `vary` header naming x-holocron-cache (the count of `^vary` lines must remain `0`, not merely empty of that token)",
                "any `set-cookie` header (`0` matching lines)",
                "a max-age or s-maxage value other than `60`",
                "`0` lines matching `^x-holocron-cache:`, which would mean the header was dropped by finalizeDocumentResponse"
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
      "description": "GIVEN the built Worker is serving and the platform origin is stopped WHEN a GET is issued for /d/share-e2e-figures THEN the response is 502 with `cache-control: no-store`, carries no x-holocron-cache header, and never enters the cache",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null,
      "verification_service": "wrangler-local workerd on 127.0.0.1:8788 with the platform origin deliberately down",
      "scenario": {
        "id": "EDGE-001-AC-4",
        "primary": false,
        "tier": "visible",
        "test_tier": "unit",
        "verification_service": "wrangler-local workerd on 127.0.0.1:8788 with the platform origin deliberately stopped",
        "topology": "curl -> wrangler-local workerd (127.0.0.1:8788) -> proxy.ts transient-failure branch; the platform origin on 127.0.0.1:4111 is disconnected and its TCP port refuses",
        "negative_control": {
          "would_fail_if": [
            "the header is stamped once at the top of the proxy for every response instead of on the two cacheable branches, so a disconnected origin's 502 advertises a cache state it never had",
            "the outage response is a static error-boundary 200 that the boundary then caches, so a stubbed shell is stored as a valid public document",
            "the origin is not genuinely disconnected \u2014 anything answering on 127.0.0.1:4111 makes this case a mock of an outage rather than an outage, and the verifier probes the port and refuses to pass if so"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "booted-worker-origin-down",
            "action": {
              "actor": "system",
              "steps": [
                "Probe 127.0.0.1:4111 and confirm the connection is refused",
                "Issue `curl -si http://127.0.0.1:8788/d/share-e2e-figures` twice"
              ]
            },
            "end_state": {
              "must_observe": [
                "HTTP status `502` on both requests",
                "`cache-control: no-store` on both",
                "exactly `0` lines matching `^x-holocron-cache:` on both responses",
                "exactly `0` lines matching `^cloudflare-cdn-cache-control:` on both responses",
                "a non-empty error body (`content-length` greater than `0`) on both"
              ],
              "must_not_observe": [
                "`x-holocron-cache: MISS` on a 502, which would claim the outage participated in caching",
                "`x-holocron-cache: HIT` on the second 502, which would mean the outage was cached",
                "an empty body (`content-length: 0`) on either response",
                "HTTP status `200` on either request"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "`node packages/web/scripts/verify-public-cache.mjs --case cache-state-observable` exits 0 against the real wrangler-local workerd, proving MISS on the fill, HIT on the settled repeat, and no x-holocron-cache header inside the stored entry.",
      "maps_to_ac": "AC-1",
      "verify": "node packages/web/scripts/verify-public-cache.mjs --case cache-state-observable"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "`node packages/web/scripts/verify-public-cache.mjs --case document-200` and `--case public-privacy` both still exit 0, proving the sprint 01 header invariants are untouched.",
      "maps_to_ac": "AC-3",
      "verify": "node packages/web/scripts/verify-public-cache.mjs --case document-200 && node packages/web/scripts/verify-public-cache.mjs --case public-privacy"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "`node packages/web/scripts/verify-public-cache.mjs --case origin-502-and-public-matcher` exits 0 with the origin down, and the 502 carries zero x-holocron-cache lines.",
      "maps_to_ac": "AC-4",
      "verify": "node packages/web/scripts/verify-public-cache.mjs --case origin-502-and-public-matcher"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "Sprint 01 gate step 23 still reads 0: `curl -si http://127.0.0.1:8788/d/share-e2e-figures | grep -ci -e '^set-cookie' -e '^vary'` prints 0.",
      "maps_to_ac": "AC-3",
      "verify": "curl -si http://127.0.0.1:8788/d/share-e2e-figures | grep -ci -e '^set-cookie' -e '^vary'"
    }
  ]
}
-->
