# TASK: EDGE-004 — Sprint-05 lane part 2 — the negative-cache proof spec: 404 header pair, HIT on a dead link, exactly zero new origin requests across twenty repeats (flow: the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach)

> **Sprint:** [sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge](./SPRINT.md)
> **Agent:** — · **Type:** FEATURE · **Points:** 3 · **Wave:** D
> **Status:** ✅ Completed
> **Commit:** 330a58609639bdff5f7de3dd436a4c41591043c3 (APPROVED cycle 1; merged 6aa0bc2d). All gates reproduced green on the reviewer's own stack; the tracked operator-replay artifact refreshed to the token-free 6564-byte body (verified a real capture). Escalated defect chartered out as FIX-EDGE-004-1: one cold MISS emits TWO concurrent origin GETs (vinext worker runtime doesn't dedupe concurrent React cache() calls in page.tsx's privileged hop) — independently reproduced by the reviewer at this spec's own <=1-fill oracle; the lane is green on its natural HIT-first journey and becomes cold-capable once the FIX lands. Note: the committed cycle-1/green/lint.log is mislabeled (an earlier spec revision's format complaint, not prompt-input.tsx; live lint exits 0).
> **Priority:** P0 · **Assignee:** cloudflare-workers-implementer · **Proposed by:** cloudflare-workers-planner
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

Hold the locked edge observables for a revoked share link in one RED-first Playwright lane spec driven as an api_client against the built Worker: the withdrawn 404 carries the exact 60-second live-document cache pair with a MISS-or-HIT stamp and zero set-cookie/vary, repeats are served from caches.default with HIT stamps, and twenty repeat visits add exactly zero GET /article/ lines to the device origin's real access log after the at-most-one fill.

## Why

Success state: The locked run_cmd exits 0 reporting 1 passed against the real built Worker (wrangler-local workerd), the real platform origin booted with HOLO_ORIGIN_REQUEST_LOG=1, and seeded Postgres; FLOW-READ05-EDGE-CACHE.json carries the captured headers, the per-visit stamps, and the byte-marked log window; the governed coldboot check passes; and the captured pre-implementation RED log exists showing the fail-closed precondition failure (or, post-seed, the header/HIT failure the contingency fixed).

## How to verify

- **test — the locked edge flow (PRIMARY):** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep "UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach"` — exit 0; playwright reports 1 passed; FLOW-READ05-EDGE-CACHE.json written under .tmp/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/e2e-evidence/
- **test — withdrawn-404 header pair (AC-2):** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep "EDGE-004/withdrawn-404-carries-the-live-document-cache-pair"` — exit 0
- **test — cached-surface byte stability (AC-3):** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep "EDGE-004/the-cached-withdrawn-body-is-the-public-surface-byte-stable-across-miss-to-hit"` — exit 0
- **test — channel calibration / fail-closed (AC-4):** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep "EDGE-004/the-accounting-channel-is-calibrated-or-the-spec-fails-closed-by-name"` — exit 0
- **typecheck:** `pnpm --filter @holocron/web typecheck` — exit 0
- **lint:** `pnpm --filter @holocron/web lint` — exit 0

## Scope

**WRITE-ALLOWED:**

- `packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts` (NEW — the only default write)
- `packages/web/proxy.ts` (CONTINGENCY ONLY — named escalation if the RED run exposes a real withdrawn-branch defect; capture both runs)
- `packages/web/worker/` (CONTINGENCY ONLY — same named escalation, same evidence duty)

**WRITE-PROHIBITED:**

- packages/web/e2e/sprint-05/fixtures/revocation.ts — READ05-001's lane helper (wave C); consumed, never written
- packages/web/e2e/sprint-05/withdrawn-page.spec.ts — READ05-001's locked core-flow spec
- packages/platform/** — the seed (PLAT-012), the driver (PLAT-013), and the origin request-log channel are upstream contracts
- packages/web/next.config.ts, packages/web/playwright.config.ts — not this task's surface
- .spec/e2e-policy/** — governed policies are read-only inputs
- .spec/prds/** and .spec/scenarios/** — DECLARED DEVIATIONS are recorded in the spec header, never edited into the scenario files (sprint-03/04 precedent)
- Any file not explicitly listed in write_allowed

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

## CRITICAL CONSTRAINTS (Never tier)

- MUST: The locked test's title is byte-equal to the flow id UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach, and the PRIMARY AC's verify is byte-equal to the locked run_cmd from human-flows.json.
- MUST: Fail closed at the precondition: consume the lane helper's already-revoked path; if share-e2e-revoked is not revoked, the spec fails BEFORE any header capture or accounting — that is the honest pre-PLAT-012 RED, and it must be captured to the red log path.
- MUST: Origin traffic is counted ONLY from the real packages/platform/.origin-request-log.jsonl via byte-mark windows, with the channel calibrated by a direct-to-origin GET of a DIFFERENT seeded token (e.g. share-e2e-plain at E2E_ORIGIN_URL, default http://127.0.0.1:4111); a missing or unresponsive channel fails the spec by name (origin-request-channel-style), never a fabricated zero.
- MUST: Record the DECLARED DEVIATIONS verbatim in the spec header: '3 edge locations' is unobservable at the single harness origin (one workerd caches.default at http://127.0.0.1:8788) until Sprint 06's PUBLIC_DOCS_ORIGIN cutover, and the negative-cache semantics under proof (status-keyed entry, 60s TTL, pathname-only key) are location-independent; the 60-second bound is satisfied vacuously because the drive's pre-revocation 200 is origin-direct, so no live 200 ever enters the edge.
- MUST: Contingency is by name only: if the RED run exposes a genuine withdrawn-branch defect (a Vary leak, a missing CDN header on the 404), fix it at the seam in proxy.ts / worker/index.ts and capture BOTH the RED and GREEN runs; proxy.ts's landed semantics are the contract — anything beyond that seam is an escalation, not silent scope creep.
- NEVER: Never stub, mock, or intercept the Worker, the origin, the log channel, or caches.default (no page.route/context.route, no addInitScript, no storageState planting); never test.skip, test.fixme, or test.fail.
- NEVER: Never arrange coldness inside the spec: no deleting .wrangler/state, no Worker restart, no x-holocron-inner-render header, no assigning E2E_BASE_URL — cache state is OBSERVED off x-holocron-cache, and the first GET may legitimately answer MISS or HIT (the lane helper's already-revoked replay path may have warmed the edge).
- NEVER: Never count origin traffic from response headers or HIT stamps, and never re-seed, re-share, or re-mint the token inside the spec (re-seeding restores is_public=true and silently converts the proof into a live-document proof).
- NEVER: Never widen proxy.ts's matcher, add a PURGE or any state-mutating verb to /d/:token, or change PUBLIC_CACHE_CONTROL's 60 seconds (it is load-bearing for EDGE-003's TTL deadline).
- NEVER: Never report done while the RED log is missing, the artifact was written before the assertions, or a contingency edit landed outside the named seam.
- STRICTLY: GET only — HEAD skips the boundary entirely (isPublicDocumentRequest requires GET) and receives no x-holocron-cache stamp.
- STRICTLY: The origin-accounting oracle is 'at most one /article/share-e2e-revoked fill line in the whole window and exactly zero lines attributable to the twenty repeats' — never 'exactly one MISS', because the already-revoked replay path can legitimately answer HIT with zero fill lines.
- STRICTLY: Allow a short bounded settle for event.waitUntil(cache.put) before asserting HIT (one retry after ~1s, fail on persistent MISS — never loop); the twenty repeats run inside the 60-second TTL so no refill can pollute the window.
- STRICTLY: The 21-visit journey and the artifact write live in the locked flow-titled test (artifact written LAST, only for a run that asserted); the focused companion tests (header pair, MISS→HIT byte-stability, channel calibration) each verify through their own --grep token on this same file.

## SPECIFICATION

**Objective:** Hold the locked edge observables for a revoked share link in one RED-first Playwright lane spec driven as an api_client against the built Worker: the withdrawn 404 carries the exact 60-second live-document cache pair with a MISS-or-HIT stamp and zero set-cookie/vary, repeats are served from caches.default with HIT stamps, and twenty repeat visits add exactly zero GET /article/ lines to the device origin's real access log after the at-most-one fill.

**Success state:** The locked run_cmd exits 0 reporting 1 passed against the real built Worker (wrangler-local workerd), the real platform origin booted with HOLO_ORIGIN_REQUEST_LOG=1, and seeded Postgres; FLOW-READ05-EDGE-CACHE.json carries the captured headers, the per-visit stamps, and the byte-marked log window; the governed coldboot check passes; and the captured pre-implementation RED log exists showing the fail-closed precondition failure (or, post-seed, the header/HIT failure the contingency fixed).

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1: Twenty repeat visits to the revoked link add zero origin traffic (the gate's own measurement) [PRIMARY]
  GIVEN: the revoked-link-live-stack fixture is up: the built Worker on 127.0.0.1:8788, the origin with its request-log JSONL live, seed v18 with share-e2e-revoked revoked through the real platform API, and the lane helper's already-revoked confirm passed (fail closed otherwise)
  WHEN:  the spec byte-marks packages/platform/.origin-request-log.jsonl, issues one GET /d/share-e2e-revoked capturing status and headers, issues the identical GET twenty more times recording each x-holocron-cache stamp, then reads the log file's window since the byte mark and writes the artifact
  THEN:  all 21 responses are 404 with the exact 60s pair, at least one repeat stamps HIT, exactly zero new /article/share-e2e-revoked lines follow the first GET's at-most-one fill, the withdrawn body carries [data-public-surface], and FLOW-READ05-EDGE-CACHE.json lands with headers, stamps and the log window

  FLOW_REF:              UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  built vinext Worker under wrangler-local workerd (http://127.0.0.1:8788) + real platform origin (E2E_ORIGIN_URL, default http://127.0.0.1:4111) booted with HOLO_ORIGIN_REQUEST_LOG=1 and run-scoped HOLO_KEY_MCP + seeded Postgres (seed v18) + the real origin access-log JSONL channel at packages/platform/.origin-request-log.jsonl
  SURFACE_POLICY:        .spec/e2e-policy/surface.json
  TDD_STATE:             none
  TEST_FILE:             packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts
  TEST_FUNCTION:         UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach
  VERIFY:                `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep "UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach"`

  SCENARIO (validated — zero CRITICAL via validate_scenario.py):
    START_REF:        revoked-link-live-stack
    TIER / TOPOLOGY:  visible · single-node · integration
    NEGATIVE_CONTROL: would fail if the spec counts origin traffic from response headers or HIT stamps instead of reading the real origin access-log file, the cache put is skipped for 404 responses, so every repeat visit reaches the origin and the window counts 20 article lines, the spec fabricates a zero when the log channel is dead instead of failing by name, the fixture is never actually revoked, so the link serves a live 200 and the withdrawn branch is never exercised
    EVIDENCE:         api_response (required_capture=True)
    CASE:
      ACTION:       api_client: confirm the already-revoked state through the lane helper (fail closed if share-e2e-revoked is not revoked); byte-mark packages/platform/.origin-request-log.jsonl (file length snapshot, verify-share-token-boundary.mjs openAccountingChannel discipline); issue one GET to /d/share-e2e-revoked and capture status plus the full header set; issue the identical GET twenty more times, recording each response's x-holocron-cache stamp; read the log file's window since the byte mark and count /article/share-e2e-revoked lines; write the captured headers, the 21 stamps, and the log window to .tmp/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/e2e-evidence/FLOW-READ05-EDGE-CACHE.json LAST, only for a run that asserted
      MUST_OBSERVE: all 21 responses answer HTTP 404 | every response carries `cache-control: public, max-age=60, s-maxage=60` and `cloudflare-cdn-cache-control: max-age=60` | at least 1 of the 21 responses stamps `x-holocron-cache: HIT` | the log window holds at most 1 `/article/share-e2e-revoked` line in total (the first GET's fill: 0 if it answered HIT on the already-revoked replay path, 1 if MISS) and exactly 0 lines attributable to any of the twenty repeats | the withdrawn body carries the `[data-public-surface]` wrapper | the artifact FLOW-READ05-EDGE-CACHE.json exists containing the headers, the stamps and the log window
      MUST_NOT_OBSERVE: HTTP 200 on any of the 21 visits | 20 or 21 origin article lines for share-e2e-revoked — the start signature where every visit hammers the sleeping device | any `set-cookie` or `vary` header on any captured response | a missing `x-holocron-cache` header on any of the 21 responses

### AC-2: The withdrawn 404 carries the exact live-document cache pair (T-READ-022)
  GIVEN: the revoked-link-live-stack fixture is up and the lane helper's already-revoked confirm has passed
  WHEN:  a single GET is issued to /d/share-e2e-revoked through the Worker and the full header set is captured (cold or warm cache alike)
  THEN:  the response is a real HTTP 404 (never a 200 carrying 404 content) with `cache-control: public, max-age=60, s-maxage=60`, `cloudflare-cdn-cache-control: max-age=60`, exactly one `x-holocron-cache: MISS|HIT` stamp, zero set-cookie and zero vary

  FLOW_REF:              UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  built vinext Worker under wrangler-local workerd (http://127.0.0.1:8788) + real platform origin booted with HOLO_ORIGIN_REQUEST_LOG=1 + seeded Postgres (seed v18)
  SURFACE_POLICY:        .spec/e2e-policy/surface.json
  TDD_STATE:             none
  TEST_FILE:             packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts
  TEST_FUNCTION:         UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach
  VERIFY:                `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep "UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach"`

  SCENARIO (validated — zero CRITICAL via validate_scenario.py):
    START_REF:        revoked-link-live-stack
    TIER / TOPOLOGY:  visible · single-node · integration
    NEGATIVE_CONTROL: would fail if the withdrawn branch bypasses the cache with no-store, so the 404 is never cached like a live document, the withdrawn branch answers 200-carrying-404-content, which the edge would cache as a valid document — the exact failure the route contract forbids, a Vary or Set-Cookie leak survives onto the withdrawn response, fragmenting or identity-marking the supposedly identity-free surface, the header oracle greps a static fixture instead of the live response, so a stubbed header table would satisfy it
    EVIDENCE:         api_response (required_capture=True)
    CASE:
      ACTION:       api_client: confirm the already-revoked state through the lane helper; issue a single GET to /d/share-e2e-revoked and capture the complete header set off the live response
      MUST_OBSERVE: HTTP status `404` — a real 404 status, the edge caches on status | `cache-control: public, max-age=60, s-maxage=60` character-for-character | `cloudflare-cdn-cache-control: max-age=60` character-for-character | exactly 1 `x-holocron-cache` header whose value is `MISS` or `HIT` (the already-revoked replay path may have warmed the edge)
      MUST_NOT_OBSERVE: HTTP `200` on the withdrawn link | any `set-cookie` header (count 0) | any `vary` header (count 0) | `cache-control: no-store` (the bypass posture) or any max-age other than 60

### AC-3: What the edge caches is the designed public surface, byte-stable across MISS to HIT
  GIVEN: a first GET of /d/share-e2e-revoked has been answered and, if it filled the cache, a short bounded settle has let event.waitUntil(cache.put) finish
  WHEN:  the identical GET is repeated inside the 60-second TTL and both bodies are compared
  THEN:  both the fill and the repeat bodies carry the `[data-public-surface]` wrapper, the repeat stamps `x-holocron-cache: HIT`, and the repeat's body length equals the first's (the cached bytes are the designed surface, not a re-render or a bare status shell)

  FLOW_REF:              UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  built vinext Worker under wrangler-local workerd (http://127.0.0.1:8788) + its caches.default entry for /__public-cache/d/share-e2e-revoked + real platform origin + seeded Postgres (seed v18)
  SURFACE_POLICY:        .spec/e2e-policy/surface.json
  TDD_STATE:             none
  TEST_FILE:             packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts
  TEST_FUNCTION:         UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach
  VERIFY:                `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep "UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach"`

  SCENARIO (validated — zero CRITICAL via validate_scenario.py):
    START_REF:        revoked-link-live-stack
    TIER / TOPOLOGY:  visible · single-node · integration
    NEGATIVE_CONTROL: would fail if the cache put is skipped for 404, so the repeat re-renders at the origin and differs from the first body, the stored entry carries a stale MISS claim that is served back on the hit instead of the derived HIT, the wrapper oracle greps only the fill response, so a static shell cached in place of the designed surface would pass, caches.default is a no-op, so no HIT is ever observed inside the TTL
    EVIDENCE:         api_response (required_capture=True)
    CASE:
      ACTION:       api_client: issue a GET to /d/share-e2e-revoked, recording body length, a body hash, and the cache stamp; after a bounded settle (~1s, one retry — fail on persistent MISS), issue the identical GET again inside the 60-second TTL; read `[data-public-surface]` off both bodies and compare lengths
      MUST_OBSERVE: both bodies contain the `[data-public-surface]` wrapper | the repeat stamps `x-holocron-cache: HIT` | the repeat's body length equals the first response's, and both are greater than 0
      MUST_NOT_OBSERVE: a second response whose body length differs from the first's (a re-render instead of an edge hit) | a body with no `[data-public-surface]` wrapper — a bare status shell cached as the public surface | `x-holocron-cache: MISS` persisting on the repeat after the settle

### AC-4: Fail closed: an unrevoked fixture or a dead log channel fails the spec by name, never a fabricated zero
  GIVEN: the spec's accounting depends on two real preconditions — the fixture really being revoked, and the origin request-log channel really recording requests
  WHEN:  the spec runs the lane helper's already-revoked confirm and then calibrates the channel with a direct-to-origin GET /article/share-e2e-plain (a different seeded token) inside its own byte-marked window
  THEN:  the calibration window shows exactly one new article line naming share-e2e-plain and the spec proceeds to accounting; an unseeded or unrevoked fixture, or an absent/unresponsive log file, fails the spec with a named error before any counting — the captured pre-PLAT-012 RED run demonstrates the precondition arm failing honestly

  FLOW_REF:              UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  real platform origin (E2E_ORIGIN_URL, default http://127.0.0.1:4111) booted with HOLO_ORIGIN_REQUEST_LOG=1 writing packages/platform/.origin-request-log.jsonl + seeded Postgres (seed v18) + READ05-001's lane helper against the real platform API
  SURFACE_POLICY:        .spec/e2e-policy/surface.json
  TDD_STATE:             none
  TEST_FILE:             packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts
  TEST_FUNCTION:         UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach
  VERIFY:                `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep "UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach"`

  SCENARIO (validated — zero CRITICAL via validate_scenario.py):
    START_REF:        revoked-link-live-stack
    TIER / TOPOLOGY:  visible · single-node · integration
    NEGATIVE_CONTROL: would fail if the spec fabricates a zero when the channel is dead instead of failing by name, the precondition is assumed rather than confirmed, so an unseeded fixture silently produces a grammar-refused 404 that never exercises the withdrawn branch, the calibration probe targets the token under test, polluting the counted window and making the zero unprovable, the calibration line is asserted from a canned string rather than read from the real file window
    EVIDENCE:         api_response (required_capture=True)
    CASE:
      ACTION:       api_client: run the lane helper's already-revoked confirm for share-e2e-revoked — the spec fails closed here if the fixture is unseeded or not revoked (the honest pre-PLAT-012 RED); byte-mark the log and issue a direct-to-origin GET /article/share-e2e-plain (a different seeded token) at the origin URL; read the calibration window from the real log file and require exactly 1 article line naming share-e2e-plain
      MUST_OBSERVE: the calibration window shows exactly `1` new `/article/share-e2e-plain` line — the channel is proven live before any accounting runs | the helper confirms the revoked state (document 00000000-0000-4000-8000-b00000000013 is_public=false) and the spec proceeds
      MUST_NOT_OBSERVE: a fabricated `0` when the log file is absent or unresponsive — the spec must fail with a named `origin-request-channel`-style error instead | accounting that begins before the precondition confirm — the pre-PLAT-012 RED failed exactly there: unseeded fixture, fail closed, zero requests counted | a calibration probe against share-e2e-revoked itself, which would add a line to the window the primary AC counts

## TEST CRITERIA

| ID | Criterion (boolean) | Maps to | Verify |
|----|--------------------|---------|--------|
| TC-1 | The locked edge-flow run exits 0 and reports 1 passed for the flow-titled test, with FLOW-READ05-EDGE-CACHE.json written under the sprint evidence tree. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep "UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach"` |
| TC-2 | The withdrawn-404 header-pair companion test exits 0, proving the exact 60s pair, a real 404 status, one MISS-or-HIT stamp, and zero set-cookie/vary on the live response. | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep "EDGE-004/withdrawn-404-carries-the-live-document-cache-pair"` |
| TC-3 | The byte-stability companion test exits 0, proving the cached withdrawn body is the [data-public-surface] wrapper served byte-stable with a HIT stamp inside the TTL. | AC-3 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep "EDGE-004/the-cached-withdrawn-body-is-the-public-surface-byte-stable-across-miss-to-hit"` |
| TC-4 | The calibration companion test exits 0, proving the log channel is calibrated with a foreign-token probe before accounting and the revoked precondition is confirmed. | AC-4 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep "EDGE-004/the-accounting-channel-is-calibrated-or-the-spec-fails-closed-by-name"` |
| TC-5 | The governed coldboot policy passes on this spec (gate step 13's second half): coldboot_ok=true, exit 0. | AC-1 | `python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` |
| TC-6 | The RED proof exists and is non-empty: the pre-implementation run of the locked run_cmd, captured failing at the unseeded-fixture precondition (pre-PLAT-012) or at a header/HIT failure (post-seed, pre-fix). | AC-4 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep "UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach"` |

## READING LIST (max 5 — canonical pattern first)

1. `packages/web/e2e/first-paint-cold-cache.spec.ts` [The sprint-02 cold-cache lane spec: one flow-titled test, cache state OBSERVED off x-holocron-cache (never arranged — no Worker restart, no state deletion, no inner-render header), the warm-start TTL wait-out and waitUntil-settle discipline, and the artifact written LAST only for a run that asserted.]
   - Lines: all
2. `packages/web/scripts/verify-share-token-boundary.mjs` [openAccountingChannel (lines ~452-521): byte-mark snapshot windows on packages/platform/.origin-request-log.jsonl, calibration with a known direct-to-origin request, and the fail-closed origin-request-channel: unavailable discipline — this spec's origin accounting copies that shape instead of trusting response headers.]
   - Lines: all
3. `packages/web/proxy.ts` [CACHE_STATE_HEADER (:78), the pathname-only cache key cacheKeyRequest (:109-114), and the 200/404 cache branch (:198-230) — put only on 200/404, the clean clone stored without a stamp, MISS on the returned copy, no-store on everything else. Any contingency fix happens here at the seam.]
   - Lines: all
4. `packages/platform/src/http/origin-request-log.ts` [The JSONL channel semantics: HOLO_ORIGIN_REQUEST_LOG gate, run-scoped truncation at boot (a gated origin run starts with an empty log — do not expect pre-boot lines), one line per /article/ request written synchronously before the response returns, which is exactly what the byte-mark window relies on.]
   - Lines: all
5. `.spec/prds/web-client/tasks/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/SPRINT.md` [Gate steps 5, 8 (THE GATE), 12, 13 — the exact curl oracles this spec automates — plus the Promotion Notes' DECLARED DEVIATIONS wording to carry verbatim into the spec header.]
   - Lines: all

## DESIGN

**References:** `.spec/prds/web-client/tasks/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/SPRINT.md`

**Enrichment references:** `.spec/prds/web-client/tasks/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/SPRINT.md`, `packages/web/proxy.ts`

**Interaction notes:**

- The cached artifact IS the designed withdrawn page: header-pair and HIT assertions run against the same two-tier 404 body DESIGN-009 ships — never a stripped or alternate withdrawn response manufactured for the cache lane.
- Cache headers are a reader-facing calm property, not ops plumbing: the 404 must carry the identical posture as a live 200 (public, max-age=60, s-maxage=60 plus Cloudflare-CDN-Cache-Control: max-age=60, x-holocron-cache MISS|HIT) — a no-store or bypass on the withdrawn branch would hammer the sleeping device, the exact failure CAP-EDGE-01 exists to prevent.
- Keep header oracles on the response object (never a DOM read); keep the origin-log window accounting as a file-artifact evidence capture under the sprint evidence tree; allow a short settle before asserting HIT (proxy.ts documents the waitUntil trap on the cache fill).
- If a RED run exposes a markup-side gap, route it back to DESIGN-009's three files — do not reshape the body from the proxy/worker side; proxy.ts/worker write access is the named contingency for a withdrawn-branch cache gap only.
- Wave ordering: PLAT-012 (seed v18) -> PLAT-013 (driver + HOLO_KEY_MCP plumbing) -> READ05-001 (lane helper + core-flow spec) -> this task. The spec imports the helper from packages/web/e2e/sprint-05/fixtures/revocation.ts and never re-drives the MCP unshare itself — the helper is idempotent and owns that wire.
- Run-stack contract: the Worker is served OUTSIDE Playwright (pnpm --filter @holocron/web build:worker && pnpm --filter @holocron/web dev:worker, port 8788); the origin runs with HOLO_ORIGIN_REQUEST_LOG=1 and the run-scoped HOLO_KEY_MCP (PLAT-013 plumbs it into the e2e harness so the lane runs green inside pnpm e2e:web; ad-hoc runs follow SPRINT.md gate step 1). The spec reads E2E_BASE_URL / E2E_ORIGIN_URL with ?? defaults and never assigns them.
- Contingency protocol: proxy.ts / worker/ writes are escalation-only. If the RED run exposes a genuine withdrawn-branch defect (a Vary leak, a missing CDN header on the 404), fix it at the seam, keep proxy.ts's landed semantics intact (200/404-only put, exact 60s pair, per-branch MISS/HIT, pathname-only key), and capture BOTH the failing and passing runs. Anything beyond that seam is an escalation to the orchestrator, not silent scope creep.
- Cold-cache honesty: the spec never arranges coldness. The first GET may answer MISS or HIT depending on whether the lane helper's confirm path already warmed the edge for this token; the oracles are written so both are provable outcomes ('at most one fill line', 'MISS or HIT' on the first stamp). The human gate's .wrangler/state purge (step 5) is a person-at-a-shell act and stays out of test sources per the coldboot policy.
- Test-file layout: one locked flow-titled test carrying the 21-visit journey and the artifact write, plus three focused companion tests (header pair, byte-stability, calibration) so each supplementary AC verifies through its own --grep token on this same file — the sprint-04 unfurl-head.spec.ts multi-test lane pattern.

**Pattern:** One RED-first Playwright spec driving the built Worker as an api_client (request context, GET only) with the Worker served out-of-band. The locked flow-titled test performs the full journey: precondition confirm via the lane helper, log byte-mark, one header-capturing GET, twenty identical repeats, window read from the real log file, artifact write LAST. Origin accounting copies the verifier's byte-mark + calibration + fail-closed-by-name discipline; cache state is observed off x-holocron-cache, never arranged.
**Pattern source:** packages/web/e2e/first-paint-cold-cache.spec.ts (sprint-02 cold-cache lane: flow-titled test, observed coldness, TTL/settle handling, artifact-written-last) + packages/web/scripts/verify-share-token-boundary.mjs openAccountingChannel (byte-mark windowing, calibrated channel, honest zero)
**Anti-pattern:** Counting origin traffic from HIT stamps or assuming zero because responses say HIT; arranging coldness by deleting .wrangler/state or restarting the Worker inside the spec; planting the inner-render loop-guard header; writing the artifact before the assertions; stubbing the log channel or the lane helper; a 21-request loop with no byte-marked window, in which a refill outside the window would be invisible; demanding 'exactly one MISS' when the already-revoked replay path legitimately answers HIT with zero fill lines.

## AGENT INSTRUCTIONS (TDD flow per AC)

For each acceptance criterion: RED (write one failing test exercising GIVEN-WHEN-THEN; run the AC's VERIFY; capture the failure output) → GREEN (minimal code to pass) → REFACTOR (keep green). The PRIMARY AC's RED must be a failing functional/e2e run at the human surface against real services — never a unit test, never a mock. Record TDD_STATE per AC.

## VERIFICATION GATES

- **test — the locked edge flow (PRIMARY):** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep "UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach"` — exit 0; playwright reports 1 passed; FLOW-READ05-EDGE-CACHE.json written under .tmp/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/e2e-evidence/
- **test — withdrawn-404 header pair (AC-2):** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep "EDGE-004/withdrawn-404-carries-the-live-document-cache-pair"` — exit 0
- **test — cached-surface byte stability (AC-3):** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep "EDGE-004/the-cached-withdrawn-body-is-the-public-surface-byte-stable-across-miss-to-hit"` — exit 0
- **test — channel calibration / fail-closed (AC-4):** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep "EDGE-004/the-accounting-channel-is-calibrated-or-the-spec-fails-closed-by-name"` — exit 0
- **typecheck:** `pnpm --filter @holocron/web typecheck` — exit 0
- **lint:** `pnpm --filter @holocron/web lint` — exit 0
- **governed coldboot policy (gate step 13, second half):** `python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` — coldboot_ok=true, exit 0
- **governed surface policy (the flow record pins it for this spec):** `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --policy .spec/e2e-policy/surface.json --governed` — surface_ok=true, exit 0
- **RED evidence (TDD):** `test -s .tmp/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/e2e-evidence/FLOW-READ05-EDGE-CACHE.red.log` — exit 0 — the pre-implementation run of the identical run_cmd, captured failing at the unseeded-fixture precondition (pre-PLAT-012) or at a header/HIT failure (post-seed, pre-contingency-fix); never an invented pass

## REVIEW (for the cloudflare-workers-implementer review pass)

- One test per AC; tests verify behavior not implementation
- RED evidence present in TDD_STATE history (where requires_red_evidence)
- Minimal implementation; no gold-plating; SCOPE respected (git diff --name-only ⊆ write_allowed)
- Scenarios' MUST_OBSERVE literals actually asserted (no weakened oracles)

## DEPENDENCIES

- Depends on: PLAT-012, READ05-001
- Blocks: —

## REQUIREMENT-CONTRACT v1 (machine-readable)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "EDGE-004",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "revoked-link-live-stack": {
      "description": "The full real stack with the revoked fixture in place: Postgres seeded at v18 carrying document 19 `share-e2e-revoked` (id 00000000-0000-4000-8000-b00000000013) whose row was moved to is_public=false / share_token NULL through the real platform API (tools/call unshare_document over POST /mcp); the platform origin running with HOLO_ORIGIN_REQUEST_LOG=1 and the run-scoped HOLO_KEY_MCP so its JSONL channel at packages/platform/.origin-request-log.jsonl is live; and the built vinext Worker served by wrangler dev --local on 127.0.0.1:8788 outside Playwright.",
      "seed_method": "public_api",
      "records": [
        "`pnpm seed:e2e --json` reports documents 19 / seed_version 18 and lists share-e2e-revoked (PLAT-012)",
        "PLAT-013's driver revoked it: tools/call unshare_document via POST /mcp -> {\"documentId\":\"00000000-0000-4000-8000-b00000000013\",\"isPublic\":false}; the row reads f|t (is_public=false, token NULL)",
        "origin booted HOLO_ORIGIN_REQUEST_LOG=1 HOLO_KEY_MCP=<run-scoped> bun packages/platform/src/index.ts — the log channel truncates at boot and records one JSONL line per /article/ request",
        "Worker booted pnpm --filter @holocron/web build:worker && pnpm --filter @holocron/web dev:worker on 127.0.0.1:8788; no /d/share-e2e-revoked request was issued through the Worker before revocation (the pre-revocation 200 confirm is origin-direct)",
        "READ05-001's lane helper confirms the already-revoked state before this spec's accounting begins"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "primary": true,
      "flow_ref": "UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach",
      "test_file": "packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts",
      "test_function": "UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep \"UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach\"",
      "test_tier": "integration",
      "verification_service": "built vinext Worker under wrangler-local workerd (http://127.0.0.1:8788) + real platform origin (E2E_ORIGIN_URL, default http://127.0.0.1:4111) booted with HOLO_ORIGIN_REQUEST_LOG=1 and run-scoped HOLO_KEY_MCP + seeded Postgres (seed v18) + the real origin access-log JSONL channel at packages/platform/.origin-request-log.jsonl",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "type": "acceptance_criterion",
      "description": "GIVEN the revoked-link-live-stack fixture is up: the built Worker on 127.0.0.1:8788, the origin with its request-log JSONL live, seed v18 with share-e2e-revoked revoked through the real platform API, and the lane helper's already-revoked confirm passed (fail closed otherwise) WHEN the spec byte-marks packages/platform/.origin-request-log.jsonl, issues one GET /d/share-e2e-revoked capturing status and headers, issues the identical GET twenty more times recording each x-holocron-cache stamp, then reads the log file's window since the byte mark and writes the artifact THEN all 21 responses are 404 with the exact 60s pair, at least one repeat stamps HIT, exactly zero new /article/share-e2e-revoked lines follow the first GET's at-most-one fill, the withdrawn body carries [data-public-surface], and FLOW-READ05-EDGE-CACHE.json lands with headers, stamps and the log window",
      "unit_test_justified": null,
      "maps_to_ac": null,
      "scenario": {
        "primary": true,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "built vinext Worker under wrangler-local workerd (http://127.0.0.1:8788) + real platform origin booted with HOLO_ORIGIN_REQUEST_LOG=1 + seeded Postgres (seed v18) + the real origin access-log JSONL channel",
        "negative_control": {
          "would_fail_if": [
            "the spec counts origin traffic from response headers or HIT stamps instead of reading the real origin access-log file",
            "the cache put is skipped for 404 responses, so every repeat visit reaches the origin and the window counts 20 article lines",
            "the spec fabricates a zero when the log channel is dead instead of failing by name",
            "the fixture is never actually revoked, so the link serves a live 200 and the withdrawn branch is never exercised"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "revoked-link-live-stack",
            "action": {
              "actor": "api_client",
              "steps": [
                "confirm the already-revoked state through the lane helper (fail closed if share-e2e-revoked is not revoked)",
                "byte-mark packages/platform/.origin-request-log.jsonl (file length snapshot, verify-share-token-boundary.mjs openAccountingChannel discipline)",
                "issue one GET to /d/share-e2e-revoked and capture status plus the full header set",
                "issue the identical GET twenty more times, recording each response's x-holocron-cache stamp",
                "read the log file's window since the byte mark and count /article/share-e2e-revoked lines",
                "write the captured headers, the 21 stamps, and the log window to .tmp/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/e2e-evidence/FLOW-READ05-EDGE-CACHE.json LAST, only for a run that asserted"
              ]
            },
            "end_state": {
              "must_observe": [
                "all 21 responses answer HTTP 404",
                "every response carries `cache-control: public, max-age=60, s-maxage=60` and `cloudflare-cdn-cache-control: max-age=60`",
                "at least 1 of the 21 responses stamps `x-holocron-cache: HIT`",
                "the log window holds at most 1 `/article/share-e2e-revoked` line in total (the first GET's fill: 0 if it answered HIT on the already-revoked replay path, 1 if MISS) and exactly 0 lines attributable to any of the twenty repeats",
                "the withdrawn body carries the `[data-public-surface]` wrapper",
                "the artifact FLOW-READ05-EDGE-CACHE.json exists containing the headers, the stamps and the log window"
              ],
              "must_not_observe": [
                "HTTP 200 on any of the 21 visits",
                "20 or 21 origin article lines for share-e2e-revoked — the start signature where every visit hammers the sleeping device",
                "any `set-cookie` or `vary` header on any captured response",
                "a missing `x-holocron-cache` header on any of the 21 responses"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-2",
      "primary": false,
      "flow_ref": "UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach",
      "test_file": "packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts",
      "test_function": "UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep \"UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach\"",
      "test_tier": "integration",
      "verification_service": "built vinext Worker under wrangler-local workerd (http://127.0.0.1:8788) + real platform origin booted with HOLO_ORIGIN_REQUEST_LOG=1 + seeded Postgres (seed v18)",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "type": "acceptance_criterion",
      "description": "GIVEN the revoked-link-live-stack fixture is up and the lane helper's already-revoked confirm has passed WHEN a single GET is issued to /d/share-e2e-revoked through the Worker and the full header set is captured (cold or warm cache alike) THEN the response is a real HTTP 404 (never a 200 carrying 404 content) with `cache-control: public, max-age=60, s-maxage=60`, `cloudflare-cdn-cache-control: max-age=60`, exactly one `x-holocron-cache: MISS|HIT` stamp, zero set-cookie and zero vary",
      "unit_test_justified": null,
      "maps_to_ac": null,
      "scenario": {
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "built vinext Worker under wrangler-local workerd (http://127.0.0.1:8788) + real platform origin + seeded Postgres (seed v18)",
        "negative_control": {
          "would_fail_if": [
            "the withdrawn branch bypasses the cache with no-store, so the 404 is never cached like a live document",
            "the withdrawn branch answers 200-carrying-404-content, which the edge would cache as a valid document — the exact failure the route contract forbids",
            "a Vary or Set-Cookie leak survives onto the withdrawn response, fragmenting or identity-marking the supposedly identity-free surface",
            "the header oracle greps a static fixture instead of the live response, so a stubbed header table would satisfy it"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "revoked-link-live-stack",
            "action": {
              "actor": "api_client",
              "steps": [
                "confirm the already-revoked state through the lane helper",
                "issue a single GET to /d/share-e2e-revoked and capture the complete header set off the live response"
              ]
            },
            "end_state": {
              "must_observe": [
                "HTTP status `404` — a real 404 status, the edge caches on status",
                "`cache-control: public, max-age=60, s-maxage=60` character-for-character",
                "`cloudflare-cdn-cache-control: max-age=60` character-for-character",
                "exactly 1 `x-holocron-cache` header whose value is `MISS` or `HIT` (the already-revoked replay path may have warmed the edge)"
              ],
              "must_not_observe": [
                "HTTP `200` on the withdrawn link",
                "any `set-cookie` header (count 0)",
                "any `vary` header (count 0)",
                "`cache-control: no-store` (the bypass posture) or any max-age other than 60"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-3",
      "primary": false,
      "flow_ref": "UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach",
      "test_file": "packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts",
      "test_function": "UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep \"UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach\"",
      "test_tier": "integration",
      "verification_service": "built vinext Worker under wrangler-local workerd (http://127.0.0.1:8788) + its caches.default entry for /__public-cache/d/share-e2e-revoked + real platform origin + seeded Postgres (seed v18)",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "type": "acceptance_criterion",
      "description": "GIVEN a first GET of /d/share-e2e-revoked has been answered and, if it filled the cache, a short bounded settle has let event.waitUntil(cache.put) finish WHEN the identical GET is repeated inside the 60-second TTL and both bodies are compared THEN both the fill and the repeat bodies carry the `[data-public-surface]` wrapper, the repeat stamps `x-holocron-cache: HIT`, and the repeat's body length equals the first's (the cached bytes are the designed surface, not a re-render or a bare status shell)",
      "unit_test_justified": null,
      "maps_to_ac": null,
      "scenario": {
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "built vinext Worker under wrangler-local workerd (http://127.0.0.1:8788) with its real caches.default + real platform origin + seeded Postgres (seed v18)",
        "negative_control": {
          "would_fail_if": [
            "the cache put is skipped for 404, so the repeat re-renders at the origin and differs from the first body",
            "the stored entry carries a stale MISS claim that is served back on the hit instead of the derived HIT",
            "the wrapper oracle greps only the fill response, so a static shell cached in place of the designed surface would pass",
            "caches.default is a no-op, so no HIT is ever observed inside the TTL"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "revoked-link-live-stack",
            "action": {
              "actor": "api_client",
              "steps": [
                "issue a GET to /d/share-e2e-revoked, recording body length, a body hash, and the cache stamp",
                "after a bounded settle (~1s, one retry — fail on persistent MISS), issue the identical GET again inside the 60-second TTL",
                "read `[data-public-surface]` off both bodies and compare lengths"
              ]
            },
            "end_state": {
              "must_observe": [
                "both bodies contain the `[data-public-surface]` wrapper",
                "the repeat stamps `x-holocron-cache: HIT`",
                "the repeat's body length equals the first response's, and both are greater than 0"
              ],
              "must_not_observe": [
                "a second response whose body length differs from the first's (a re-render instead of an edge hit)",
                "a body with no `[data-public-surface]` wrapper — a bare status shell cached as the public surface",
                "`x-holocron-cache: MISS` persisting on the repeat after the settle"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-4",
      "primary": false,
      "flow_ref": "UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach",
      "test_file": "packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts",
      "test_function": "UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep \"UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach\"",
      "test_tier": "integration",
      "verification_service": "real platform origin (E2E_ORIGIN_URL, default http://127.0.0.1:4111) booted with HOLO_ORIGIN_REQUEST_LOG=1 writing packages/platform/.origin-request-log.jsonl + seeded Postgres (seed v18) + READ05-001's lane helper against the real platform API",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "type": "acceptance_criterion",
      "description": "GIVEN the spec's accounting depends on two real preconditions — the fixture really being revoked, and the origin request-log channel really recording requests WHEN the spec runs the lane helper's already-revoked confirm and then calibrates the channel with a direct-to-origin GET /article/share-e2e-plain (a different seeded token) inside its own byte-marked window THEN the calibration window shows exactly one new article line naming share-e2e-plain and the spec proceeds to accounting; an unseeded or unrevoked fixture, or an absent/unresponsive log file, fails the spec with a named error before any counting — the captured pre-PLAT-012 RED run demonstrates the precondition arm failing honestly",
      "unit_test_justified": null,
      "maps_to_ac": null,
      "scenario": {
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real platform origin booted with HOLO_ORIGIN_REQUEST_LOG=1 + the real JSONL log channel + seeded Postgres (seed v18)",
        "negative_control": {
          "would_fail_if": [
            "the spec fabricates a zero when the channel is dead instead of failing by name",
            "the precondition is assumed rather than confirmed, so an unseeded fixture silently produces a grammar-refused 404 that never exercises the withdrawn branch",
            "the calibration probe targets the token under test, polluting the counted window and making the zero unprovable",
            "the calibration line is asserted from a canned string rather than read from the real file window"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "revoked-link-live-stack",
            "action": {
              "actor": "api_client",
              "steps": [
                "run the lane helper's already-revoked confirm for share-e2e-revoked — the spec fails closed here if the fixture is unseeded or not revoked (the honest pre-PLAT-012 RED)",
                "byte-mark the log and issue a direct-to-origin GET /article/share-e2e-plain (a different seeded token) at the origin URL",
                "read the calibration window from the real log file and require exactly 1 article line naming share-e2e-plain"
              ]
            },
            "end_state": {
              "must_observe": [
                "the calibration window shows exactly `1` new `/article/share-e2e-plain` line — the channel is proven live before any accounting runs",
                "the helper confirms the revoked state (document 00000000-0000-4000-8000-b00000000013 is_public=false) and the spec proceeds"
              ],
              "must_not_observe": [
                "a fabricated `0` when the log file is absent or unresponsive — the spec must fail with a named `origin-request-channel`-style error instead",
                "accounting that begins before the precondition confirm — the pre-PLAT-012 RED failed exactly there: unseeded fixture, fail closed, zero requests counted",
                "a calibration probe against share-e2e-revoked itself, which would add a line to the window the primary AC counts"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The locked edge-flow run exits 0 and reports 1 passed for the flow-titled test, with FLOW-READ05-EDGE-CACHE.json written under the sprint evidence tree.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep \"UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The withdrawn-404 header-pair companion test exits 0, proving the exact 60s pair, a real 404 status, one MISS-or-HIT stamp, and zero set-cookie/vary on the live response.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep \"EDGE-004/withdrawn-404-carries-the-live-document-cache-pair\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "The byte-stability companion test exits 0, proving the cached withdrawn body is the [data-public-surface] wrapper served byte-stable with a HIT stamp inside the TTL.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep \"EDGE-004/the-cached-withdrawn-body-is-the-public-surface-byte-stable-across-miss-to-hit\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "The calibration companion test exits 0, proving the log channel is calibrated with a foreign-token probe before accounting and the revoked precondition is confirmed.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep \"EDGE-004/the-accounting-channel-is-calibrated-or-the-spec-fails-closed-by-name\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "The governed coldboot policy passes on this spec (gate step 13's second half): coldboot_ok=true, exit 0.",
      "maps_to_ac": "AC-1",
      "verify": "python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --policy .spec/e2e-policy/coldboot.json --governed"
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "The RED proof exists and is non-empty: the pre-implementation run of the locked run_cmd, captured failing at the unseeded-fixture precondition (pre-PLAT-012) or at a header/HIT failure (post-seed, pre-fix).",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep \"UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach\""
    }
  ]
}
-->

</details>
