# Task EDGE-003: First paint on a cold edge cache is server-rendered text with nothing asked of the reader
> Status: ✅ Completed
> Commit: 7177b8fa (reviewed APPROVED; merged to main)
> Sprint: [Sprint 02](./SPRINT.md)

## What this does

One Playwright test, titled with the locked flow id, that reads MISS off the navigation response, records a per-frame census with a maximum skeleton/dialog count of 0, identifies the first-contentful-paint element as a `p` carrying seeded prose, confirms the JavaScript-disabled raw body already contains `Batch size above 32`, confirms zero Set-Cookie and zero redirect on the navigation, and writes paint-trace.json as the captured artifact.

## Why

Prove that a stranger arriving on a genuinely cold edge cache, on a throttled connection, is shown document prose as the first thing painted, is never shown a loading placeholder at any frame, and is never asked for identity — no cookie, no redirect to sign-in, no modal.

## How to verify

`pnpm --filter @holocron/web exec playwright test packages/web/e2e/first-paint-cold-cache.spec.ts --project=chromium --grep "UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader"`

## Scope

- packages/web/e2e/first-paint-cold-cache.spec.ts (NEW)
- packages/web/e2e/fixtures/paint-trace.ts (NEW)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 02](./SPRINT.md)
> Status: Backlog
> Assignee: `cloudflare-workers-implementer`
> Priority: P0
> Points: 5
> Wave: B
> Task type: FEATURE
> Proposed by: `cloudflare-workers-planner`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Critical constraints

- **MUST:** The Playwright test TITLE must be the exact string `UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader`, slash included, because the locked verify command greps for it.
- **MUST:** TTL-WAIT, TWO ATTEMPTS, 65-SECOND DEADLINE. Read `x-holocron-cache` off the navigation Response. MISS: measure this attempt. HIT: sleep the remaining TTL (60s minus elapsed, plus a 2s margin) and re-navigate once. A second HIT, or blowing the 65-second deadline, is a REAL failure meaning the boundary stopped honouring sprint 01's pinned Cache-Control — not a flake, and never retried.
- **MUST:** The HIT-path failure message must name the remedy verbatim so a second press produces an instruction rather than a puzzle: `edge cache still warm for share-e2e-long after waiting out the pinned 60s TTL — either the Worker is not honouring Cache-Control: public, max-age=60, s-maxage=60, or something is re-warming the key. Restart the Worker (pnpm --filter @holocron/web dev:worker) and press play again.`
- **MUST:** The skeleton census must be PER-FRAME, installed via addInitScript BEFORE any document script runs: a requestAnimationFrame loop from navigation start through load plus a 500ms grace, recording on every frame the count of `[role=dialog], [class*=skeleton], [class*=shimmer], [class*=spinner], [aria-busy="true"]`. The assertion is that the MAXIMUM across all frames is 0.
- **MUST:** Capture the RED proof with share-e2e-long ALREADY SEEDED. A red caused by a missing database row proves nothing about client rendering. Capture it against the warm path, or against a deliberately client-rendered variant, so the failure is about cache state and first paint.
- **NEVER:** Never `test.skip`, `test.fixme`, `test.fail` or any runtime gate. `test.fail()` exits 0 and manufactures a green where a real failure is required; it is the stub prohibition wearing a Playwright hat.
- **NEVER:** Never `page.route`, `route.fulfill` or `route.abort` — interception fabricates the very response the census then measures.
- **NEVER:** Never `storageState`, `context.addCookies`, `localStorage.setItem` or `sessionStorage.setItem` — the start state is literally 0 cookies and 0 storage entries.
- **NEVER:** Never set the `x-holocron-inner-render` header on any request. It is proxy.ts's own loop guard; a request carrying it skips the cache branch entirely and would 'prove' a cold first paint while never touching the edge cache. It is first in the coldboot policy for this reason.
- **NEVER:** Never assign E2E_BASE_URL inside the spec.
- **NEVER:** Never assert skeleton absence with a single post-load querySelectorAll. Those selectors match nothing in the repo today (verified: 0 hits across app/ and components/screens/), so a post-load query is vacuously true and would pass against a page that flashed a skeleton for ten frames.
- **STRICTLY:** Chromium only. Fast 3G emulation needs a CDP session, which WebKit does not provide. Set the phone viewport and colorScheme through `test.use` inside the spec rather than by adding a Playwright project.
- **STRICTLY:** Do NOT 'fix' the repo-relative path in the verify command to a package-relative one. Playwright treats positional arguments as regex filters against absolute test paths, so `packages/web/e2e/first-paint-cold-cache.spec.ts` matches correctly under `pnpm --filter` cwd AND satisfies the checker's command_is_exact(). Shortening it to `e2e/…` fails the checker.

## Specification

**Objective:** Prove that a stranger arriving on a genuinely cold edge cache, on a throttled connection, is shown document prose as the first thing painted, is never shown a loading placeholder at any frame, and is never asked for identity — no cookie, no redirect to sign-in, no modal.

**Success state:** One Playwright test, titled with the locked flow id, that reads MISS off the navigation response, records a per-frame census with a maximum skeleton/dialog count of 0, identifies the first-contentful-paint element as a `p` carrying seeded prose, confirms the JavaScript-disabled raw body already contains `Batch size above 32`, confirms zero Set-Cookie and zero redirect on the navigation, and writes paint-trace.json as the captured artifact.

## Done when

- [ ] AC-1: GIVEN share-e2e-long is published and the edge cache holds no entry for it, requested from a browser context with 0 cookies and 0 storage entries on a Fast 3G profile WHEN the public URL is opened with a per-frame census recording and, separately, fetched again with JavaScript disabled THEN the first contentful paint element is a `p` of body prose, the raw HTML body already contains `Batch size above 32`, the maximum skeleton/shimmer/spinner/dialog count across every recorded frame is 0, and the navigation response carries no Set-Cookie and no redirect
- [ ] AC-2: GIVEN the same stack with /d/share-e2e-long already cached at the edge inside its 60-second TTL WHEN the spec navigates and reads x-holocron-cache THEN it reports HIT, the spec waits out the remaining TTL and re-navigates exactly once, and a second HIT or a blown 65-second deadline fails with the verbatim remedy message
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Acceptance criteria

### AC-1: A cold, throttled first paint is document prose with no placeholder and no identity asked [PRIMARY]

- **GIVEN:** share-e2e-long is published and the edge cache holds no entry for it, requested from a browser context with 0 cookies and 0 storage entries on a Fast 3G profile
- **WHEN:** the public URL is opened with a per-frame census recording and, separately, fetched again with JavaScript disabled
- **THEN:** the first contentful paint element is a `p` of body prose, the raw HTML body already contains `Batch size above 32`, the maximum skeleton/shimmer/spinner/dialog count across every recorded frame is 0, and the navigation response carries no Set-Cookie and no redirect
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** wrangler-local workerd on 127.0.0.1:8788, the platform origin on 127.0.0.1:4111, seeded Postgres, and real Chromium under CDP Fast 3G emulation
- **FLOW_REF:** `UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader`
- **TEST_FILE:** `packages/web/e2e/first-paint-cold-cache.spec.ts`
- **TEST_FUNCTION:** `UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader`
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **TDD_STATE:** `red`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/first-paint-cold-cache.spec.ts --project=chromium --grep "UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader"`

#### Scenario contract

```json
{
  "negative_control": {
    "would_fail_if": [
      "the page is client-rendered, so the first response body is an empty shell hydrated later and the JavaScript-disabled fetch finds no prose",
      "a loading skeleton is rendered while the document query is in flight \u2014 caught by the per-frame maximum, invisible to a post-load query",
      "the document HTML is fetched client-side and the server returns a static app shell"
    ]
  },
  "cases": [
    {
      "start_ref": "cold-edge-share-e2e-long",
      "action": {
        "actor": "user",
        "steps": [
          "Open a fresh Chromium context with no cookies and no storage, attach a CDP session and apply Fast 3G (latency 562.5ms, download 180000 B/s, upload 84375 B/s)",
          "Install the per-frame census through addInitScript, then navigate to http://127.0.0.1:8788/d/share-e2e-long and read x-holocron-cache off the navigation Response",
          "Open a second context with javaScriptEnabled false and fetch the same URL, capturing the raw response body"
        ]
      },
      "end_state": {
        "must_observe": [
          "`x-holocron-cache: MISS` on the measured navigation response",
          "the first contentful paint element has tagName `P` and its text is a substring of the seeded document prose",
          "the raw HTML response body from the JavaScript-disabled context contains the string `Batch size above 32`",
          "maximum count of `[role=dialog], [class*=skeleton], [class*=shimmer], [class*=spinner], [aria-busy=\"true\"]` across every recorded animation frame is `0`",
          "`0` response headers matching `set-cookie` on the navigation response",
          "`context.cookies()` returns an array of length `0` after load",
          "`response.request().redirectedFrom()` is null and the final pathname is `/d/share-e2e-long`"
        ],
        "must_not_observe": [
          "an empty article body in the first response",
          "a redirect to `/sign-in`",
          "a `Set-Cookie` header on the response",
          "any element with a `dialog` role at any recorded frame"
        ]
      }
    }
  ],
  "id": "SC-AC-1",
  "primary": true,
  "test_tier": "e2e",
  "tier": "visible",
  "topology": "single-node",
  "verification_service": "wrangler-local workerd on 127.0.0.1:8788, the platform origin on 127.0.0.1:4111, seeded Postgres, and real Chromium under CDP Fast 3G emulation",
  "evidence": {
    "artifact_type": "file_artifact",
    "required_capture": true
  }
}
```

### AC-2: Coldness is observed, and a warm start is waited out rather than measured

- **GIVEN:** the same stack with /d/share-e2e-long already cached at the edge inside its 60-second TTL
- **WHEN:** the spec navigates and reads x-holocron-cache
- **THEN:** it reports HIT, the spec waits out the remaining TTL and re-navigates exactly once, and a second HIT or a blown 65-second deadline fails with the verbatim remedy message
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** wrangler-local workerd on 127.0.0.1:8788 with a deliberately pre-warmed cache entry
- **FLOW_REF:** `UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader`
- **TEST_FILE:** `packages/web/e2e/first-paint-cold-cache.spec.ts`
- **TEST_FUNCTION:** `UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader`
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **TDD_STATE:** `red`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/first-paint-cold-cache.spec.ts --project=chromium --grep "UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader"`

#### Scenario contract

```json
{
  "id": "EDGE-003-AC-2",
  "primary": false,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "wrangler-local workerd on 127.0.0.1:8788 with a deliberately pre-warmed cache entry, plus real Chromium",
  "topology": "Chromium (CDP Fast 3G) -> wrangler-local workerd (127.0.0.1:8788) -> proxy.ts caches.default -> platform origin (127.0.0.1:4111) -> Postgres",
  "negative_control": {
    "would_fail_if": [
      "the spec ignores x-holocron-cache and measures whatever the first navigation returns, so a warm static replay out of caches.default passes identically to a cold load \u2014 the exact defect this flow exists to close",
      "the spec retries until it happens to see a MISS, so a boundary that stopped emitting Cache-Control (an empty cache policy) is converted into a silent success",
      "the coldness precondition is arranged by a stubbed or mocked cache rather than observed on the live response, in which case the wait is theatre"
    ]
  },
  "evidence": {
    "artifact_type": "file_artifact",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "warm-edge-share-e2e-long",
      "action": {
        "actor": "user",
        "steps": [
          "Warm the key with one prior `curl -si http://127.0.0.1:8788/d/share-e2e-long` and sleep 1 second so the waitUntil put settles",
          "Run the locked verify command and let the spec read x-holocron-cache off its first navigation Response"
        ]
      },
      "end_state": {
        "must_observe": [
          "the first navigation Response header `x-holocron-cache` reads `HIT`",
          "the spec issues exactly `2` navigation attempts in total",
          "the second navigation Response header `x-holocron-cache` reads `MISS` and the measurement proceeds against that attempt",
          "total wall time from the first navigation to the start of measurement is greater than `58` seconds and less than `65` seconds",
          "the process exit code is `0`"
        ],
        "must_not_observe": [
          "first paint measured on a navigation whose x-holocron-cache read `HIT`",
          "more than `2` navigation attempts",
          "`0` navigations reporting `MISS`, i.e. a pass with no cold measurement ever taken",
          "`0` lines matching `^x-holocron-cache:` on either navigation (the header absent, which is the empty start state before EDGE-001 lands)"
        ]
      }
    }
  ]
}
```

## Test criteria

| ID | Statement | Maps to | Verify |
|---|---|---|---|
| TC-1 | The locked verify command exits 0 against a cold edge, with the navigation reporting MISS, the first-paint element a `p` of seeded prose, the per-frame placeholder maximum 0, zero Set-Cookie, no redirect, and the JavaScript-disabled raw body containing `Batch size above 32`. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/first-paint-cold-cache.spec.ts --project=chromium --grep "UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader"` |
| TC-2 | With the key deliberately pre-warmed, the same command still exits 0, having read HIT, waited out the remaining TTL, re-navigated exactly once and measured against a MISS — within 65 seconds. | AC-2 | `curl -si http://127.0.0.1:8788/d/share-e2e-long > /dev/null && pnpm --filter @holocron/web exec playwright test packages/web/e2e/first-paint-cold-cache.spec.ts --project=chromium --grep "UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader"` |
| TC-3 | With a skeleton element injected for the first ~800ms and removed before load, the same command exits NON-ZERO naming a per-frame maximum above 0 — proving the census is the oracle and not decoration. | AC-3 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/first-paint-cold-cache.spec.ts --project=chromium --grep "UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader"` |
| TC-4 | `.tmp/e2e-web/run-artifacts/first-paint-cold-cache/paint-trace.json` exists, is newer than the run start, and carries the per-frame counts, the observed cache state and the first-paint element identity. | AC-4 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/first-paint-cold-cache.spec.ts --project=chromium --grep "UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader"` |
| TC-5 | The governed lints pass for this flow: e2e_surface_check.py --governed against .spec/e2e-policy/surface.json and coldboot_check.py --governed against .spec/e2e-policy/coldboot.json both exit 0 for this spec. | AC-1 | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/first-paint-cold-cache.spec.ts --policy .spec/e2e-policy/surface.json --governed && python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/first-paint-cold-cache.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` |

## Reading list

- .spec/scenarios/UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader.scenario.md — the locked contract, read in full before writing a line
- .spec/e2e-policy/coldboot.json — every forbidden pattern is a real trap in this repo, x-holocron-inner-render above all
- .spec/e2e-policy/surface.json — the product targets this spec must actually assert on
- packages/web/playwright.config.ts — read the determinism policy in its docblock; this task changes nothing in it
- packages/web/e2e/public-reader-server-only.spec.ts and reference-flow.spec.ts — house style for driving the built Worker without booting it
- packages/web/proxy.ts — the branch that emits x-holocron-cache and the 60-second constant the TTL wait is bound to
- .spec/prds/web-client/tasks/sprint-01-.../WEB-010-the-reference-flow-spec-figures-survive-a-cold-boot.md — the shape of a spec that owns a cold-boot claim in this repo

## Guardrails

**WRITE-ALLOWED**

- packages/web/e2e/first-paint-cold-cache.spec.ts (NEW)
- packages/web/e2e/fixtures/paint-trace.ts (NEW)

**WRITE-PROHIBITED**

- packages/web/playwright.config.ts — owned by the journey task this sprint; viewport and colorScheme go through test.use, throttling through CDP
- packages/web/proxy.ts — owned by EDGE-001
- scripts/lib/e2e-web/** — the harness owns the Worker lifecycle; this spec never touches it
- packages/web/e2e/*.spec.ts other than the new file
- .spec/e2e-policy/** — owned by the design lens

## Design

- **Approach:** One spec file, one fixture module. paint-trace.ts exports an addInitScript payload that installs, before any document script: a requestAnimationFrame loop pushing `{t, placeholders}` per frame until load plus 500ms; a PerformanceObserver on `paint` and `largest-contentful-paint` capturing the element painted at the first-contentful-paint mark; and a getter the spec reads back through page.evaluate. The spec attaches a CDP session, applies Fast 3G (latency 562.5, download 180000, upload 84375), navigates, branches on the x-holocron-cache header, measures, opens a second `javaScriptEnabled: false` context for the raw-body check, asserts the header/cookie/redirect census, and writes paint-trace.json last so the artifact exists only for a run that reached its assertions.
- **Rejected Alternatives:** A CDP screencast filmstrip — dropped in fusion. Frames are images; you cannot query a selector in a PNG. The per-frame DOM census carries the assertion and the human filmstrip is the DevTools gate step.
- **Rejected Alternatives:** Element Timing API attributes on the prose — would require adding elementtiming markup to product components for a test's benefit.
- **Rejected Alternatives:** A third Playwright project for throttling — a per-test CDP session needs no config change and no contended write path.

## Boundary contracts

- The spec NEVER boots, restarts, kills or repoints the Worker, and never intercepts traffic. playwright.config.ts stays webServer-less and route-free — whatever answers the base URL is exactly what is tested. This task writes nothing into playwright.config.ts.
- Coldness is OBSERVED, not arranged: the spec reads x-holocron-cache off the page.goto() Response and branches on it. It never deletes .wrangler/state, never restarts a process, never sets x-holocron-inner-render.
- The 65-second deadline is bound to EDGE-001's 60-second PUBLIC_CACHE_CONTROL. If that constant changes, this deadline changes in the same commit or the flow reds for a reason that is not a product defect.

## Evidence gates

- Real-service gate: every criterion runs against the wrangler-local workerd, the real platform origin, seeded Postgres and real Chromium. Nothing is mocked, nothing is intercepted, the Worker is never booted or restarted by the spec.
- Governed lints: e2e_surface_check.py --governed and coldboot_check.py --governed both exit 0 for this spec (TC-5).
- Artifact gate: run_flow.py fingerprints paint-trace.json and rejects a carried-over file.
- RED proof gate: `run_flow.py --expect red` must record a genuine failure captured with share-e2e-long ALREADY SEEDED — against the warm path or an injected client-rendered variant. A red caused by a missing database row is not a valid red proof for this flow and must be rejected at review.
- Suite gate: `pnpm e2e:web` from a clean checkout still exits 0 with 0 failed and 0 skipped once this spec joins the suite.
- **AC-3-MOVED:** `see rationale` — You are right and I take the judgement. AC-3 asserts that the SPEC fails, not that the product behaves — it is a mutation proof, and forcing it into a scenario contract makes it read like product behaviour it is not. Moving it does not weaken it; a strained scenario invites a reviewer to skim, whereas a named mutation gate is something a reviewer runs. Add verbatim to EDGE-003 verification_gates: 'Anti-vacuity mutation gate (BLOCKING). Inject an element carrying class `skeleton` into the reading column for approximately the first 800ms of the load and remove it before load completes, then run the locked verify command unchanged. It MUST exit non-zero with a failure naming a per-frame placeholder maximum greater than 0. A post-load document.querySelectorAll on the same selectors returns 0 in this state — verified in this checkout, those selectors match nothing at all in packages/web/app or packages/web/components/screens today — so a spec that passes this mutation is measuring nothing and the per-frame census is decoration. Reviewer runs this before accepting AC-1.'
- **AC-4-MOVED:** `see rationale` — Artifact freshness is runner bookkeeping, not an acceptance criterion, and run_flow.py already fingerprints the artifact and rejects a carried-over file — so this AC was re-asserting a guarantee the harness enforces upstream of it. Let the fingerprint carry freshness, exactly as you suggested. The one substantive thing it named that the fingerprint does NOT cover is folded into the existing artifact gate instead: 'paint-trace.json must be written AFTER the assertions run, and must record the per-frame placeholder count array, the observed x-holocron-cache value for every navigation attempt, and the first-paint element as tagName `P` carrying an excerpt of the seeded prose. An artifact written unconditionally at test start exists identically whether the run passed or failed and is not evidence.'

## Review criteria

- Every AC has real RED evidence and independently reproducible GREEN evidence.
- Tests exercise the named real service and fail if that integration breaks.
- No core behavior is mocked, stubbed, skipped, or replaced with test-only instrumentation.
- The implementation stays within WRITE-ALLOWED and preserves every critical constraint.
- The reviewer records `APPROVED` or actionable `NEEDS_FIXES` findings tied to evidence.

## Dependencies

### Depends on

- EDGE-001
- PLAT-005

### Blocks

- none

## Notes

This task is the sole owner of a locked flow, so its primary criterion carries the flow_ref verbatim and its test title IS the flow id. Two things a reviewer should check first, because they are the two ways this spec can pass while proving nothing. First, the census must be per-frame: I verified in this checkout that skeleton, shimmer and spinner selectors match nothing at all in app/ or components/screens/ today, so a post-load querySelectorAll is vacuously true and would sail past a page that flashed a placeholder for ten frames. AC-3 exists to make that impossible to fake — if TC-3 does not actually fail against the injected skeleton, the census is decoration and the criterion is not met. Second, the RED proof must be captured with the token seeded. A red from a missing database row is the easiest false RED available here and it proves nothing about client rendering, which is the thing AC-5 of UC-READ-02 actually promises.

### PRD references

- .spec/prds/web-client/06-uc-read.md (UC-READ-02 AC-4, AC-5)
- .spec/prds/web-client/11-e2e-testing-criteria.md (T-READ-009, T-READ-010)
- .spec/prds/web-client/10-technical-requirements/10-routing.md (Route contract: /d/[token] document state, 'text visible on first paint')
- .spec/scenarios/UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader.scenario.md

### Capabilities

- CAP-AUTH-02

### Coding standards

- The addInitScript payload is a plain serialisable function — no imports, no closures over spec scope.
- Every magic number (562.5, 180000, 84375, 60000, 65000, 800) gets a named constant with a one-line comment saying where it comes from.
- The remedy message is a single exported constant so the spec and the SPRINT.md gate step cannot drift apart.

</details>

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "EDGE-003",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "cold-edge-share-e2e-long": {
      "description": "share-e2e-long published (4,200 words, 14 headings, title `Edge Inference Cost Curves`, published date 2026-03-12, containing the sentence `Batch size above 32 stops improving throughput on the smaller node`), the built Worker serving on 127.0.0.1:8788, and no edge cache entry for that token \u2014 proven by `x-holocron-cache: MISS` on the measured navigation rather than assumed.",
      "seed_method": "cli",
      "records": [
        "`bun packages/platform/src/cli/holo.ts seed:e2e --reset` writes the share-e2e-long document row with a non-null title and published date",
        "`pnpm e2e:web` clears packages/web/.wrangler/state/v3/cache (harness.mjs:695-703) before booting the Worker",
        "the measured navigation reports `x-holocron-cache: MISS`; if it reports HIT the spec waits out the pinned 60s TTL and re-navigates once"
      ]
    },
    "warm-edge-share-e2e-long": {
      "description": "The same stack after one prior GET of /d/share-e2e-long inside the 60-second TTL, so the edge holds exactly one entry for that key. Used only as the negative control for the coldness oracle.",
      "seed_method": "cli",
      "records": [
        "the same seeded document",
        "one prior `curl -si http://127.0.0.1:8788/d/share-e2e-long` issued and its waitUntil put settled",
        "the next navigation reports `x-holocron-cache: HIT`"
      ]
    },
    "injected-skeleton-variant": {
      "description": "The same cold stack with a deliberate loading placeholder injected into the reading column for the first 800ms of the load, used to prove the per-frame census is not vacuous.",
      "seed_method": "cli",
      "records": [
        "the same seeded document on the same Worker",
        "a temporary element carrying class `skeleton` is present in the DOM for approximately the first 800ms and removed before load completes, so a post-load query would find nothing"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN share-e2e-long is published and the edge cache holds no entry for it, requested from a browser context with 0 cookies and 0 storage entries on a Fast 3G profile WHEN the public URL is opened with a per-frame census recording and, separately, fetched again with JavaScript disabled THEN the first contentful paint element is a `p` of body prose, the raw HTML body already contains `Batch size above 32`, the maximum skeleton/shimmer/spinner/dialog count across every recorded frame is 0, and the navigation response carries no Set-Cookie and no redirect",
      "test_tier": "e2e",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/first-paint-cold-cache.spec.ts --project=chromium --grep \"UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader\"",
      "maps_to_ac": null,
      "flow_ref": "UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader",
      "test_file": "packages/web/e2e/first-paint-cold-cache.spec.ts",
      "test_function": "UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader",
      "verification_service": "wrangler-local workerd on 127.0.0.1:8788, the platform origin on 127.0.0.1:4111, seeded Postgres, and real Chromium under CDP Fast 3G emulation",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "scenario": {
        "negative_control": {
          "would_fail_if": [
            "the page is client-rendered, so the first response body is an empty shell hydrated later and the JavaScript-disabled fetch finds no prose",
            "a loading skeleton is rendered while the document query is in flight \u2014 caught by the per-frame maximum, invisible to a post-load query",
            "the document HTML is fetched client-side and the server returns a static app shell"
          ]
        },
        "cases": [
          {
            "start_ref": "cold-edge-share-e2e-long",
            "action": {
              "actor": "user",
              "steps": [
                "Open a fresh Chromium context with no cookies and no storage, attach a CDP session and apply Fast 3G (latency 562.5ms, download 180000 B/s, upload 84375 B/s)",
                "Install the per-frame census through addInitScript, then navigate to http://127.0.0.1:8788/d/share-e2e-long and read x-holocron-cache off the navigation Response",
                "Open a second context with javaScriptEnabled false and fetch the same URL, capturing the raw response body"
              ]
            },
            "end_state": {
              "must_observe": [
                "`x-holocron-cache: MISS` on the measured navigation response",
                "the first contentful paint element has tagName `P` and its text is a substring of the seeded document prose",
                "the raw HTML response body from the JavaScript-disabled context contains the string `Batch size above 32`",
                "maximum count of `[role=dialog], [class*=skeleton], [class*=shimmer], [class*=spinner], [aria-busy=\"true\"]` across every recorded animation frame is `0`",
                "`0` response headers matching `set-cookie` on the navigation response",
                "`context.cookies()` returns an array of length `0` after load",
                "`response.request().redirectedFrom()` is null and the final pathname is `/d/share-e2e-long`"
              ],
              "must_not_observe": [
                "an empty article body in the first response",
                "a redirect to `/sign-in`",
                "a `Set-Cookie` header on the response",
                "any element with a `dialog` role at any recorded frame"
              ]
            }
          }
        ],
        "id": "SC-AC-1",
        "primary": true,
        "test_tier": "e2e",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "wrangler-local workerd on 127.0.0.1:8788, the platform origin on 127.0.0.1:4111, seeded Postgres, and real Chromium under CDP Fast 3G emulation",
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        }
      }
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the same stack with /d/share-e2e-long already cached at the edge inside its 60-second TTL WHEN the spec navigates and reads x-holocron-cache THEN it reports HIT, the spec waits out the remaining TTL and re-navigates exactly once, and a second HIT or a blown 65-second deadline fails with the verbatim remedy message",
      "test_tier": "e2e",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/first-paint-cold-cache.spec.ts --project=chromium --grep \"UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader\"",
      "maps_to_ac": null,
      "flow_ref": "UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader",
      "test_file": "packages/web/e2e/first-paint-cold-cache.spec.ts",
      "test_function": "UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader",
      "verification_service": "wrangler-local workerd on 127.0.0.1:8788 with a deliberately pre-warmed cache entry",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "scenario": {
        "id": "EDGE-003-AC-2",
        "primary": false,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "wrangler-local workerd on 127.0.0.1:8788 with a deliberately pre-warmed cache entry, plus real Chromium",
        "topology": "Chromium (CDP Fast 3G) -> wrangler-local workerd (127.0.0.1:8788) -> proxy.ts caches.default -> platform origin (127.0.0.1:4111) -> Postgres",
        "negative_control": {
          "would_fail_if": [
            "the spec ignores x-holocron-cache and measures whatever the first navigation returns, so a warm static replay out of caches.default passes identically to a cold load \u2014 the exact defect this flow exists to close",
            "the spec retries until it happens to see a MISS, so a boundary that stopped emitting Cache-Control (an empty cache policy) is converted into a silent success",
            "the coldness precondition is arranged by a stubbed or mocked cache rather than observed on the live response, in which case the wait is theatre"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "warm-edge-share-e2e-long",
            "action": {
              "actor": "user",
              "steps": [
                "Warm the key with one prior `curl -si http://127.0.0.1:8788/d/share-e2e-long` and sleep 1 second so the waitUntil put settles",
                "Run the locked verify command and let the spec read x-holocron-cache off its first navigation Response"
              ]
            },
            "end_state": {
              "must_observe": [
                "the first navigation Response header `x-holocron-cache` reads `HIT`",
                "the spec issues exactly `2` navigation attempts in total",
                "the second navigation Response header `x-holocron-cache` reads `MISS` and the measurement proceeds against that attempt",
                "total wall time from the first navigation to the start of measurement is greater than `58` seconds and less than `65` seconds",
                "the process exit code is `0`"
              ],
              "must_not_observe": [
                "first paint measured on a navigation whose x-holocron-cache read `HIT`",
                "more than `2` navigation attempts",
                "`0` navigations reporting `MISS`, i.e. a pass with no cold measurement ever taken",
                "`0` lines matching `^x-holocron-cache:` on either navigation (the header absent, which is the empty start state before EDGE-001 lands)"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The locked verify command exits 0 against a cold edge, with the navigation reporting MISS, the first-paint element a `p` of seeded prose, the per-frame placeholder maximum 0, zero Set-Cookie, no redirect, and the JavaScript-disabled raw body containing `Batch size above 32`.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/first-paint-cold-cache.spec.ts --project=chromium --grep \"UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "With the key deliberately pre-warmed, the same command still exits 0, having read HIT, waited out the remaining TTL, re-navigated exactly once and measured against a MISS \u2014 within 65 seconds.",
      "maps_to_ac": "AC-2",
      "verify": "curl -si http://127.0.0.1:8788/d/share-e2e-long > /dev/null && pnpm --filter @holocron/web exec playwright test packages/web/e2e/first-paint-cold-cache.spec.ts --project=chromium --grep \"UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "With a skeleton element injected for the first ~800ms and removed before load, the same command exits NON-ZERO naming a per-frame maximum above 0 \u2014 proving the census is the oracle and not decoration.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/first-paint-cold-cache.spec.ts --project=chromium --grep \"UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "`.tmp/e2e-web/run-artifacts/first-paint-cold-cache/paint-trace.json` exists, is newer than the run start, and carries the per-frame counts, the observed cache state and the first-paint element identity.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/first-paint-cold-cache.spec.ts --project=chromium --grep \"UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "The governed lints pass for this flow: e2e_surface_check.py --governed against .spec/e2e-policy/surface.json and coldboot_check.py --governed against .spec/e2e-policy/coldboot.json both exit 0 for this spec.",
      "maps_to_ac": "AC-1",
      "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/first-paint-cold-cache.spec.ts --policy .spec/e2e-policy/surface.json --governed && python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/first-paint-cold-cache.spec.ts --policy .spec/e2e-policy/coldboot.json --governed"
    }
  ]
}
-->
