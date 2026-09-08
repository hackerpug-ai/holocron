# READ04-005: The reference flow: a forwarded section link lands cold, in a fresh context, with JavaScript off

> **Sprint:** [sprint-03-a-section-of-a-long-document-is-addressable-by-link](./SPRINT.md)
> **Agent:** `nextjs-implementer` · **Type:** FEATURE · **Points:** 5 · **Wave:** E
> **Status:** ✅ Completed
> **Commit:** 6251d37a5861b3f30d7e019fb4cf11289968281f · **Priority:** P0
> **Proposed By:** `nextjs-planner`
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes
> **SEEDED_EVIDENCE_REQUIRED:** yes

## Specification

**Objective.** Prove the sprint's human gate as a machine flow: a recipient's anchor address, handed to a third person, opens cold in a browser that has never seen the site and puts the named section on their screen — with JavaScript off.

**Success state.** The `Latency under batch load` anchor resolves to `<base>/d/share-e2e-long#latency-under-batch-load`; a fresh empty-storage context opened there lands the heading at `rect.top >= 3` inside a 900px viewport and off-screen after scrolling to top; the same landing succeeds with JavaScript disabled with 14 ids on the wire and zero page errors; an `h3` on the corpus document is equally handable; and an unknown fragment degrades to a 200 at the top of the document.


## Critical constraints

**MUST**
- Carry the DECLARED DEVIATION verbatim in the spec's file header AND in this task's boundary contracts, so a reader of either artifact sees it without hunting.
- Open the forwarded URL in a genuinely fresh `browser.newContext()` — no history, no warm storage — and assert the heading is off-screen after scrolling to top, which is what makes the landing a real fragment resolution rather than an artefact of a short page.
- Follow `public-reader-server-only.spec.ts:403`'s existing `browser.newContext({ javaScriptEnabled: false })` pattern rather than inventing a harness.

**NEVER**
- Never assert on `navigator.clipboard`, never grant a clipboard permission, and never add a client island to make one possible.
- Never edit `.spec/scenarios/UC-READ-04/*.scenario.md`. It is the input `flow_coverage_check.py --emit` derives the locked flow set from; a lens that edits it can change the derived output by changing its upstream.
- Never assert the absolute literal `https://docs.holocrnlib.com/...`; no local harness serves that host. It becomes observable at Sprint 06 on the real zone.
- Never use `page.route`, `context.route`, `addInitScript`, `addCookies` or `localStorage.setItem` — all are banned by both governed policies, and each would manufacture state a real stranger does not have.

**STRICTLY**
- Only `packages/web/e2e/heading-anchor-deep-link.spec.ts` may be created or modified. If an assertion cannot go green, the fix lands in READ04-001 or READ04-002, never by weakening this spec.

## Acceptance criteria

#### AC-1 — A forwarded section link lands a stranger on that section, in a context that has never seen the site

> **PRIMARY:** yes · **TDD_STATE:** none · **TEST_TIER:** `e2e`
> **FLOW_REF:** `UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe`
> **VERIFICATION_SERVICE:** built vinext Worker (workerd) 127.0.0.1:8788 + Hono origin 127.0.0.1:4111 + seeded Postgres
> **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`

**GIVEN** 
**WHEN** 
**THEN** 

- **TEST_FILE:** `packages/web/e2e/heading-anchor-deep-link.spec.ts`
- **TEST_FUNCTION:** `UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep "UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe"`

<details><summary>SCENARIO</summary>

```json
{
  "primary": true,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "built vinext Worker (workerd) 127.0.0.1:8788 + Hono origin 127.0.0.1:4111 + seeded Postgres",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "heading ids are absent from the markup, so the fragment resolves to nothing and the reader lands at scrollY 0",
      "the anchor is a static `<span>#</span>` decoration with no `href` bound to it, so there is nothing to resolve or forward",
      "the second context is not genuinely fresh — a warm cache or restored storage state would mask a cold-boot failure",
      "the outline is a hardcoded stub rather than derived from the document's own headings",
      "the heading has no `scroll-margin-top`, so it lands underneath the fixed 3px rail and the top-edge assertion fails"
    ]
  },
  "evidence": {
    "artifact_type": "screenshot",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "share-e2e-long-1440",
      "action": {
        "actor": "user",
        "steps": [
          "Open `http://127.0.0.1:8788/d/share-e2e-long` at 1440x900",
          "Find the `h2` whose text contains `Latency under batch load` and read its `a[href^=\"#\"]` element's `getAttribute('href')` and its DOM-resolved `.href`",
          "Open that resolved URL in `browser.newContext({ storageState: { cookies: [], origins: [] } })`",
          "Measure the heading's `getBoundingClientRect()` on load, then `window.scrollTo(0, 0)` and measure it again",
          "In the same fresh context count `[data-document-outline] a` and read `[data-provenance-band]` text"
        ]
      },
      "end_state": {
        "must_observe": [
          "`getAttribute('href')` equals `#latency-under-batch-load`",
          "the DOM-resolved `a.href` equals `http://127.0.0.1:8788/d/share-e2e-long#latency-under-batch-load`",
          "on load in the fresh context, the heading's `rect.top` is `>= 3` (clear of the `--rail-h` 3px rail) and its `rect.bottom` is `<= 900`",
          "`[data-document-outline] a` count in the fresh context is `14`",
          "`[data-provenance-band]` text matches `/[\\d,]+ words/` with a parsed value `>= 4200`, and contains `25 min`",
          "after `window.scrollTo(0, 0)` the heading's `rect.top` is `> 900` — it is off-screen, so the landing was a real fragment resolution and not a short page"
        ],
        "must_not_observe": [
          "a heading `rect.top` of `0` while `window.scrollY` is `0` (the landing-at-top signature of an unresolved fragment)",
          "`0` heading ids on the rendered page",
          "`0` outline entries in the fresh context",
          "an anchor whose resolved `href` does not contain `#latency-under-batch-load`",
          "an empty `[data-provenance-band]` with `0` characters of provenance text"
        ]
      }
    }
  ]
}
```
</details>

#### AC-2 — The same landing works on the first ever request with JavaScript off

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `e2e`
> **FLOW_REF:** `UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe`
> **VERIFICATION_SERVICE:** built vinext Worker (workerd) 127.0.0.1:8788 + Hono origin 127.0.0.1:4111 + seeded Postgres
> **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`

**GIVEN** 
**WHEN** 
**THEN** 

- **TEST_FILE:** `packages/web/e2e/heading-anchor-deep-link.spec.ts`
- **TEST_FUNCTION:** `UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep "UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe"`

<details><summary>SCENARIO</summary>

```json
{
  "primary": false,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "built vinext Worker (workerd) 127.0.0.1:8788 + Hono origin 127.0.0.1:4111 + seeded Postgres",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "anchors are assigned by a hydration pass, so the first cold request carries no ids and the forwarded link lands at the top",
      "the outline or the anchors are client-rendered, so a JavaScript-off reader gets prose with no addressable structure",
      "the page returns a non-200 status and the assertions run against an error document",
      "the Worker returns a static empty shell or a cached error body, so 0 heading ids are on the wire and the landing assertion runs against nothing"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "share-e2e-long-1440",
      "action": {
        "actor": "user",
        "steps": [
          "`browser.newContext({ javaScriptEnabled: false })` then `page.goto('http://127.0.0.1:8788/d/share-e2e-long#latency-under-batch-load', { waitUntil: 'load' })`",
          "Count `.typeset h2[id]` and read the target heading's rect",
          "Collect `pageerror` and console `error` events for the whole navigation"
        ]
      },
      "end_state": {
        "must_observe": [
          "response status is `200`",
          "`.typeset h2[id]` count is `14`",
          "the heading's `rect.top` is `>= 3` and `rect.bottom` is `<= 900`",
          "`0` pageerror events and `0` console error events were recorded",
          "the page contains the title text `Edge Inference Cost Curves`"
        ],
        "must_not_observe": [
          "`0` heading ids in the JavaScript-off response",
          "a heading `rect.top` of `0` at `window.scrollY` `0`",
          "`1` or more pageerror events",
          "a `0`-byte or error response body"
        ]
      }
    }
  ]
}
```
</details>

#### AC-3 — A subheading is as handable as a top-level section

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `e2e`
> **FLOW_REF:** `UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe`
> **VERIFICATION_SERVICE:** built vinext Worker (workerd) 127.0.0.1:8788 + Hono origin 127.0.0.1:4111 + seeded Postgres
> **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`

**GIVEN** 
**WHEN** 
**THEN** 

- **TEST_FILE:** `packages/web/e2e/heading-anchor-deep-link.spec.ts`
- **TEST_FUNCTION:** `UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep "UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe"`

<details><summary>SCENARIO</summary>

```json
{
  "primary": false,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "built vinext Worker (workerd) 127.0.0.1:8788 + Hono origin 127.0.0.1:4111 + seeded Postgres",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "`DocumentBody` still overrides `h2` only, so there is no `h3[id]` to select and the test cannot even start — today's state",
      "`h3` gets an id but no `HeadingAnchor`, so there is an id with no affordance to copy",
      "the `h3` lacks `scroll-margin-top`, so it lands under the fixed rail",
      "`DocumentBody` renders a static shell with the h3 override removed, so 0 `h3[id]` exist and the selection step has nothing to pick"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "share-e2e-plain-corpus",
      "action": {
        "actor": "user",
        "steps": [
          "Open `http://127.0.0.1:8788/d/share-e2e-plain` at 1440x900",
          "Select the first `.typeset h3[id]` and read its `a[href^=\"#\"]` DOM-resolved `.href`",
          "Open that URL in `browser.newContext({ storageState: { cookies: [], origins: [] } })`",
          "Measure the subheading's rect on load"
        ]
      },
      "end_state": {
        "must_observe": [
          "`.typeset h3[id]` count is `>= 1`",
          "the resolved `a.href` begins `http://127.0.0.1:8788/d/share-e2e-plain#` and its fragment equals the `h3`'s own `id`",
          "in the fresh context the subheading's `rect.top` is `>= 3` and `rect.bottom` is `<= 900`",
          "`document.getElementById(fragment)` in the fresh context is non-null and its `tagName` is `H3`"
        ],
        "must_not_observe": [
          "`0` elements matching `.typeset h3[id]` — the state at HEAD",
          "an `h3` with an `id` but `0` matching `a[href^=\"#\"]` children",
          "a resolved href whose fragment is the empty string",
          "a subheading `rect.top` of `0` at `window.scrollY` `0`"
        ]
      }
    }
  ]
}
```
</details>

#### AC-4 — A fragment that names no heading degrades to the top of the document, not to an error

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `e2e`
> **FLOW_REF:** `UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe`
> **VERIFICATION_SERVICE:** built vinext Worker (workerd) 127.0.0.1:8788 + Hono origin 127.0.0.1:4111 + seeded Postgres
> **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`

**GIVEN** 
**WHEN** 
**THEN** 

- **TEST_FILE:** `packages/web/e2e/heading-anchor-deep-link.spec.ts`
- **TEST_FUNCTION:** `UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep "UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe"`

<details><summary>SCENARIO</summary>

```json
{
  "primary": false,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "built vinext Worker (workerd) 127.0.0.1:8788 + Hono origin 127.0.0.1:4111 + seeded Postgres",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the route treats the fragment as routing input and 404s, so a stale forwarded link loses the whole document instead of just its scroll position",
      "the page renders the withdrawn state `This document is no longer shared.` for a live document",
      "the assertions run on a blank page, making the absence of an error meaningless",
      "the reader route is disconnected from the origin and serves the withdrawn placeholder for every token, so a dead data path is indistinguishable from a live document"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "share-e2e-long-1440",
      "action": {
        "actor": "user",
        "steps": [
          "Open `http://127.0.0.1:8788/d/share-e2e-long#no-such-heading` in a fresh context at 1440x900",
          "Read the response status, `window.scrollY`, the rendered `h1` text and the heading count"
        ]
      },
      "end_state": {
        "must_observe": [
          "response status is `200`",
          "`window.scrollY` is `0`",
          "the page's `h1.reading-title` text is `Edge Inference Cost Curves`",
          "`.typeset h2[id]` count is `14`",
          "`document.getElementById('no-such-heading')` is `null`"
        ],
        "must_not_observe": [
          "a `404` response status",
          "the withdrawn literal `This document is no longer shared.`",
          "`0` rendered headings (a blank page trivially satisfying the no-error claim)",
          "a `window.scrollY` greater than `0`"
        ]
      }
    }
  ]
}
```
</details>

## Test criteria

| ID | Statement | Maps to | Verify |
|---|---|---|---|
| TC-1 | The Latency under batch load anchor's getAttribute('href') is #latency-under-batch-load and its DOM-resolved a.href is <base>/d/share-e2e-long#latency-under-batch-load. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep "UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe"` |
| TC-2 | A brand-new empty-storage context opened at that resolved URL lands the heading with rect.top >= 3 and rect.bottom <= 900. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep "UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe"` |
| TC-3 | Scrolling that same fresh context to scrollY 0 puts the heading off-screen (rect.top > 900). | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep "UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe"` |
| TC-4 | The fresh context shows 14 outline entries and a provenance band matching /[\d,]+ words/ with a value >= 4200 and the literal 25 min. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep "UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe"` |
| TC-5 | With javaScriptEnabled false the first-ever request carries 14 h2 ids, lands the heading in the first viewport, and raises zero page errors. | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep "UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe"` |
| TC-6 | An h3 anchor on /d/share-e2e-plain resolves and lands in a fresh context with the target element's tagName H3. | AC-3 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep "UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe"` |
| TC-7 | /d/share-e2e-long#no-such-heading returns 200 at scrollY 0 with the title Edge Inference Cost Curves and 14 headings. | AC-4 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep "UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe"` |
| TC-8 | The spec contains zero references to navigator.clipboard, and the declared deviation is stated verbatim in its file header. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep "UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe"` |

## Reading list

- `packages/web/e2e/public-reader-server-only.spec.ts` (388-430, 480-500) — [PRIMARY PATTERN] The `browser.newContext({ javaScriptEnabled: false })` harness with pageerror/console capture and a fail-closed status assertion. Copy this shape; do not invent a new one.
- `packages/web/e2e/fixtures/reference-flow.ts` (1-60) — The three standing rules for this surface: the system under test is the BUILT Worker, every navigation is a real network request, and the seeded document is part of the contract. Also `workerBaseUrl()` and `publicReaderPath()`.
- `.spec/scenarios/UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe.scenario.md` (whole) — The locked core scenario this AC-1 proves, INCLUDING the two clauses the declared deviation covers. Read it, do not edit it.
- `.spec/e2e-policy/coldboot.json` (1-20) — The first-run guards and the two deliberate carve-outs — in particular that `storageState: { cookies: [], origins: [] }` stays legal while the path form is banned.
- `packages/web/components/molecules/HeadingAnchor.tsx` (1-50) — Why the affordance is a plain `<a href="#id">` and not a clipboard write — the doc comment already argues the ruling this deviation records.

## Guardrails

**WRITE-ALLOWED**
- packages/web/e2e/heading-anchor-deep-link.spec.ts (NEW)

**WRITE-PROHIBITED**
- .spec/scenarios/** — the input the locked flow set is derived from
- packages/web/lib/** and packages/web/components/** — READ04-001, READ04-002 and DESIGN-010 own the implementation
- packages/platform/** — PLAT-007/008/009
- packages/web/e2e/heading-slug-parity.spec.ts — READ04-004 (same wave)
- packages/web/e2e/reading-progress-phone.spec.ts — READ04-006 (same wave)
- packages/web/e2e/document-outline.spec.ts — READ04-002
- Any file not listed in write_allowed

## Design

**References**
- 06-uc-read.md UC-READ-04 AC-1 — 'copy a link to a specific heading and paste it so that a third person lands on that section'
- The holdout scenario `an-anchored-url-works-on-the-first-ever-request-with-javascript-off`, discharged by AC-2
- 10-technical-requirements/07-ui-infrastructure.md §7 and the landed UI-003 `verify-public-tree.mjs` allowlist — the guard the clipboard clause contradicts

**Interaction notes.** The human counterpart of AC-1 is deliberately the browser's own Copy Link Address on the `#` affordance, then a paste into a brand-new private window. Nothing is installed, no permission prompt appears, and the copy is performed by the browser rather than by page script — which is how every JavaScript-free documentation site has always done this. That step is written into the gate rather than quietly dropped.

**Pattern.** Cold-context flow proof — resolve the address on one page, open it in a context with no history and no storage, and assert both the landing AND the negative (off-screen after scrolling to top).

**Pattern source.** `packages/web/e2e/public-reader-server-only.spec.ts (fresh-context and JavaScript-off harness) and packages/web/e2e/first-paint-cold-cache.spec.ts:245`

**Anti-pattern.** Asserting `navigator.clipboard` content. It needs a second `"use client"` file the landed public-tree guard rejects, it is dead in the JavaScript-off sibling scenario, and `writeText(location.href)` would write the localhost URL — so the assertion could only ever pass against production.

## Verification gates

- RED evidence at `.tmp/sprint-03-a-section-of-a-long-document-is-addressable-by-link/e2e-evidence/FLOW-READ04-DEEP-LINK.red.log`: against HEAD the spec fails on every AC — the named heading does not exist, no outline renders, and no `h3[id]` exists. Capture before any dependency lands.
- ONE Playwright test named for the locked flow id covers all four ACs — the checker requires every flow-bound AC to carry the locked `run_cmd` verbatim, so per-AC `--grep` tokens are illegal here. Each AC's assertions are separate `expect` blocks inside that one test, in AC order.
- pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep "UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe" exits 0
- flow_coverage_check.py --task-plan passes: AC-1 is the sole `primary: true` owner of the core flow, and its `verify` equals the locked `run_cmd` and names both `test_file` and `test_function`
- validate_scenario.py exits 0 on AC-1's scenario
- e2e_surface_check.py --governed against .spec/e2e-policy/surface.json exits 0
- coldboot_check.py --governed against .spec/e2e-policy/coldboot.json exits 0
- grep -c 'navigator.clipboard' on the spec prints 0
- git diff --name-only is a subset of guardrails.write_allowed

## Capability & boundary

- **touches_capabilities:** ['CAP-EDGE-01']
- **provides:** ["flow-proof:UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe — the sprint's single primary owner of the locked core flow"]
- **consumes:** ['web.heading-slugs.module (READ04-001)', 'web.public-reader.outline (READ04-002)', 'fixture:gate-heading@share-e2e-long#latency-under-batch-load (PLAT-007)', 'fixture:slug-divergence-corpus@share-e2e-plain (PLAT-008)']

**Boundary contracts**
- This task OWNS `UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe`. Exactly one of its acceptance criteria (AC-1) carries `primary: true` with that `flow_ref`; no other AC in this task and no other task in the sprint may claim it. AC-1's `verify` is byte-identical to the locked `run_cmd`.
- DECLARED DEVIATION from the locked scenario, stated and not applied: the scenario's `must_observe` reads 'clipboard content equal to `https://docs.holocrnlib.com/d/share-e2e-long#latency-under-batch-load`'. Two clauses of that sentence are not observable in Sprint 03. (1) NO CLIPBOARD READ. `HeadingAnchor` is a zero-client-JS `<a href="#id">` by unanimous ruling; a clipboard write needs a second `"use client"` file, which the LANDED UI-003 guard (`verify-public-tree.mjs`, allowlist of exactly one path) rejects, and a clipboard-only affordance would be dead in the sibling holdout scenario `an-anchored-url-works-on-the-first-ever-request-with-javascript-off`. This spec therefore asserts the anchor's DOM-RESOLVED `a.href` — the same address the browser's own Copy Link Address produces — and the literal human copy is discharged by a gate step a person performs, not faked in code. (2) NO ABSOLUTE PRODUCTION HOST. The harness runs at `http://127.0.0.1:8788`; `docs.holocrnlib.com` is `packages/docs-reader`'s custom domain today and `packages/web` inherits it at SPRINT 06, alongside MCP-004's `PUBLIC_DOCS_ORIGIN` binding. Sprint 03 honestly observes the PATH+FRAGMENT `/d/share-e2e-long#latency-under-batch-load` and that the origin equals the configured public origin. The scenario file at `.spec/scenarios/UC-READ-04/` is NOT edited — it is the input `flow_coverage_check.py --emit` derives the flow set from, so editing it would launder a forbidden change through its upstream. Both corrections are recorded for the scenario authority; this flow record carries the deviation visibly instead of claiming a quiet pass.
- The forwardable address is read as the anchor's DOM-RESOLVED `a.href`, which the browser resolves against the document base — correct at `127.0.0.1:8788` and at `docs.holocrnlib.com` alike from the identical markup. `navigator.clipboard` is never referenced.
- The fresh context uses `storageState: { cookies: [], origins: [] }`, the object form the coldboot policy explicitly carves out; the banned path form `storageState: '<path>'` is never used.
- AC-1 also observes the outline's 14 entries and the band's length signal because they are clauses of the locked scenario's own `must_observe`, not because this task re-proves READ04-002. READ04-002's spec owns the outline's placement, breakpoint and headingless behaviour; this spec observes only count and presence, inside the one end-to-end landing.

## Coding standards

- The declared deviation is the spec's file-header doc comment, written in full — a reader who opens only this file must learn why the clipboard clause is not asserted and when it becomes observable
- The rail clearance floor (3px) is a named constant commented as `--rail-h` from tokens.css; the 900 viewport height and 4200 word floor are likewise named
- Fresh contexts are always closed in a `finally` so a failing assertion cannot leak a browser context into the next test
- The spec declares exactly one `test(...)` whose name is the locked flow id verbatim; AC-2..AC-4 are assertion blocks inside it, each opened by a comment naming its AC.

## Dependencies

- **depends_on:** ['READ04-001', 'READ04-002', 'PLAT-007', 'PLAT-008']
- **blocks:** —

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "READ04-005",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "share-e2e-long-1440": {
      "description": "`share-e2e-long` (seeded document 18) published at token `share-e2e-long`, title `Edge Inference Cost Curves`, body >= 4,200 words with 0 markdown h1 headings and exactly 14 `##` headings, the third of which reads `Latency under batch load` after PLAT-007's rename, served by the BUILT vinext Worker on http://127.0.0.1:8788 at a 1440x900 chromium viewport with an empty storage state",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --json` reports `\"documents\": 18` and writes the row at token `share-e2e-long`",
        "`psql \"$DATABASE_URL\" -tAc \"SELECT (SELECT count(*) FROM regexp_matches(content,'^## ','gn')) FROM documents WHERE share_token='share-e2e-long'\"` prints `14`",
        "`curl -s http://127.0.0.1:8788/d/share-e2e-long | grep -c 'Latency under batch load'` prints at least `1`"
      ]
    },
    "share-e2e-plain-corpus": {
      "description": "`share-e2e-plain` (seeded document 11) carrying PLAT-008's character-class slug-divergence corpus: for each of `.` `_` `'` `/` `:` `+` `#` `%` `&`, a non-ASCII letter and an emoji, one heading with the character INSIDE a word (diverges today) and one with it adjacent to whitespace (converges today, the negative control), giving at least 22 headings across `##`, `###` and `####`, plus at least one in-body `[label](#Fragment)` jump link — served by the BUILT Worker on http://127.0.0.1:8788 and by the origin on http://127.0.0.1:4111",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --json` still reports `\"documents\": 18` — the corpus goes into the EXISTING document 11, there is no 19th row",
        "`curl -s http://127.0.0.1:4111/article/share-e2e-plain | grep -c '<h2'` prints at least `22`",
        "`curl -s http://127.0.0.1:8788/d/share-e2e-plain` returns HTTP 200 and still contains the `E2E Hostile Markdown Fixture` section"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "primary": true,
      "description": "GIVEN the seeded long document at 1440x900 with the `Latency under batch load` heading present after PLAT-007's rename WHEN the heading's anchor `href` is resolved by the DOM and that exact URL is opened in a `browser.newContext({ storageState: { cookies: [], origins: [] } })` THEN the fresh context lands with the heading wholly inside the first viewport and clear of the fixed rail, the outline shows 14 entries and the band shows the length signal; scrolling that context to the top puts the heading off-screen",
      "flow_ref": "UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe",
      "test_tier": "e2e",
      "verification_service": "built vinext Worker (workerd) 127.0.0.1:8788 + Hono origin 127.0.0.1:4111 + seeded Postgres",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "test_file": "packages/web/e2e/heading-anchor-deep-link.spec.ts",
      "test_function": "UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep \"UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe\"",
      "scenario": {
        "primary": true,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "built vinext Worker (workerd) 127.0.0.1:8788 + Hono origin 127.0.0.1:4111 + seeded Postgres",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "heading ids are absent from the markup, so the fragment resolves to nothing and the reader lands at scrollY 0",
            "the anchor is a static `<span>#</span>` decoration with no `href` bound to it, so there is nothing to resolve or forward",
            "the second context is not genuinely fresh — a warm cache or restored storage state would mask a cold-boot failure",
            "the outline is a hardcoded stub rather than derived from the document's own headings",
            "the heading has no `scroll-margin-top`, so it lands underneath the fixed 3px rail and the top-edge assertion fails"
          ]
        },
        "evidence": {
          "artifact_type": "screenshot",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "share-e2e-long-1440",
            "action": {
              "actor": "user",
              "steps": [
                "Open `http://127.0.0.1:8788/d/share-e2e-long` at 1440x900",
                "Find the `h2` whose text contains `Latency under batch load` and read its `a[href^=\"#\"]` element's `getAttribute('href')` and its DOM-resolved `.href`",
                "Open that resolved URL in `browser.newContext({ storageState: { cookies: [], origins: [] } })`",
                "Measure the heading's `getBoundingClientRect()` on load, then `window.scrollTo(0, 0)` and measure it again",
                "In the same fresh context count `[data-document-outline] a` and read `[data-provenance-band]` text"
              ]
            },
            "end_state": {
              "must_observe": [
                "`getAttribute('href')` equals `#latency-under-batch-load`",
                "the DOM-resolved `a.href` equals `http://127.0.0.1:8788/d/share-e2e-long#latency-under-batch-load`",
                "on load in the fresh context, the heading's `rect.top` is `>= 3` (clear of the `--rail-h` 3px rail) and its `rect.bottom` is `<= 900`",
                "`[data-document-outline] a` count in the fresh context is `14`",
                "`[data-provenance-band]` text matches `/[\\d,]+ words/` with a parsed value `>= 4200`, and contains `25 min`",
                "after `window.scrollTo(0, 0)` the heading's `rect.top` is `> 900` — it is off-screen, so the landing was a real fragment resolution and not a short page"
              ],
              "must_not_observe": [
                "a heading `rect.top` of `0` while `window.scrollY` is `0` (the landing-at-top signature of an unresolved fragment)",
                "`0` heading ids on the rendered page",
                "`0` outline entries in the fresh context",
                "an anchor whose resolved `href` does not contain `#latency-under-batch-load`",
                "an empty `[data-provenance-band]` with `0` characters of provenance text"
              ]
            }
          }
        ]
      },
      "type": "acceptance_criterion",
      "maps_to_ac": null
    },
    {
      "id": "AC-2",
      "primary": false,
      "description": "GIVEN a `browser.newContext({ javaScriptEnabled: false })` that has never loaded the site WHEN the same deep-linked URL is requested as that context's very first navigation THEN all 14 heading ids are present in the HTML on the wire, the browser's native fragment scrolling lands the heading in the first viewport, and no page error is raised",
      "flow_ref": "UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe",
      "test_tier": "e2e",
      "verification_service": "built vinext Worker (workerd) 127.0.0.1:8788 + Hono origin 127.0.0.1:4111 + seeded Postgres",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "test_file": "packages/web/e2e/heading-anchor-deep-link.spec.ts",
      "test_function": "UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep \"UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe\"",
      "scenario": {
        "primary": false,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "built vinext Worker (workerd) 127.0.0.1:8788 + Hono origin 127.0.0.1:4111 + seeded Postgres",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "anchors are assigned by a hydration pass, so the first cold request carries no ids and the forwarded link lands at the top",
            "the outline or the anchors are client-rendered, so a JavaScript-off reader gets prose with no addressable structure",
            "the page returns a non-200 status and the assertions run against an error document",
            "the Worker returns a static empty shell or a cached error body, so 0 heading ids are on the wire and the landing assertion runs against nothing"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "share-e2e-long-1440",
            "action": {
              "actor": "user",
              "steps": [
                "`browser.newContext({ javaScriptEnabled: false })` then `page.goto('http://127.0.0.1:8788/d/share-e2e-long#latency-under-batch-load', { waitUntil: 'load' })`",
                "Count `.typeset h2[id]` and read the target heading's rect",
                "Collect `pageerror` and console `error` events for the whole navigation"
              ]
            },
            "end_state": {
              "must_observe": [
                "response status is `200`",
                "`.typeset h2[id]` count is `14`",
                "the heading's `rect.top` is `>= 3` and `rect.bottom` is `<= 900`",
                "`0` pageerror events and `0` console error events were recorded",
                "the page contains the title text `Edge Inference Cost Curves`"
              ],
              "must_not_observe": [
                "`0` heading ids in the JavaScript-off response",
                "a heading `rect.top` of `0` at `window.scrollY` `0`",
                "`1` or more pageerror events",
                "a `0`-byte or error response body"
              ]
            }
          }
        ]
      },
      "type": "acceptance_criterion",
      "maps_to_ac": null
    },
    {
      "id": "AC-3",
      "primary": false,
      "description": "GIVEN PLAT-008's corpus in document 11, whose headings include `###` and `####` levels WHEN the first `.typeset h3[id]` on `/d/share-e2e-plain` has its anchor href resolved and opened in a fresh context THEN that context lands with the subheading inside the first viewport, proving addressability is not an `h2`-only property",
      "flow_ref": "UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe",
      "test_tier": "e2e",
      "verification_service": "built vinext Worker (workerd) 127.0.0.1:8788 + Hono origin 127.0.0.1:4111 + seeded Postgres",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "test_file": "packages/web/e2e/heading-anchor-deep-link.spec.ts",
      "test_function": "UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep \"UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe\"",
      "scenario": {
        "primary": false,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "built vinext Worker (workerd) 127.0.0.1:8788 + Hono origin 127.0.0.1:4111 + seeded Postgres",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "`DocumentBody` still overrides `h2` only, so there is no `h3[id]` to select and the test cannot even start — today's state",
            "`h3` gets an id but no `HeadingAnchor`, so there is an id with no affordance to copy",
            "the `h3` lacks `scroll-margin-top`, so it lands under the fixed rail",
            "`DocumentBody` renders a static shell with the h3 override removed, so 0 `h3[id]` exist and the selection step has nothing to pick"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "share-e2e-plain-corpus",
            "action": {
              "actor": "user",
              "steps": [
                "Open `http://127.0.0.1:8788/d/share-e2e-plain` at 1440x900",
                "Select the first `.typeset h3[id]` and read its `a[href^=\"#\"]` DOM-resolved `.href`",
                "Open that URL in `browser.newContext({ storageState: { cookies: [], origins: [] } })`",
                "Measure the subheading's rect on load"
              ]
            },
            "end_state": {
              "must_observe": [
                "`.typeset h3[id]` count is `>= 1`",
                "the resolved `a.href` begins `http://127.0.0.1:8788/d/share-e2e-plain#` and its fragment equals the `h3`'s own `id`",
                "in the fresh context the subheading's `rect.top` is `>= 3` and `rect.bottom` is `<= 900`",
                "`document.getElementById(fragment)` in the fresh context is non-null and its `tagName` is `H3`"
              ],
              "must_not_observe": [
                "`0` elements matching `.typeset h3[id]` — the state at HEAD",
                "an `h3` with an `id` but `0` matching `a[href^=\"#\"]` children",
                "a resolved href whose fragment is the empty string",
                "a subheading `rect.top` of `0` at `window.scrollY` `0`"
              ]
            }
          }
        ]
      },
      "type": "acceptance_criterion",
      "maps_to_ac": null
    },
    {
      "id": "AC-4",
      "primary": false,
      "description": "GIVEN the same seeded long document WHEN `/d/share-e2e-long#no-such-heading` is opened in a fresh context THEN the document renders normally at the top of the page with a 200 status and no withdrawn or error state",
      "flow_ref": "UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe",
      "test_tier": "e2e",
      "verification_service": "built vinext Worker (workerd) 127.0.0.1:8788 + Hono origin 127.0.0.1:4111 + seeded Postgres",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "test_file": "packages/web/e2e/heading-anchor-deep-link.spec.ts",
      "test_function": "UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep \"UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe\"",
      "scenario": {
        "primary": false,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "built vinext Worker (workerd) 127.0.0.1:8788 + Hono origin 127.0.0.1:4111 + seeded Postgres",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the route treats the fragment as routing input and 404s, so a stale forwarded link loses the whole document instead of just its scroll position",
            "the page renders the withdrawn state `This document is no longer shared.` for a live document",
            "the assertions run on a blank page, making the absence of an error meaningless",
            "the reader route is disconnected from the origin and serves the withdrawn placeholder for every token, so a dead data path is indistinguishable from a live document"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "share-e2e-long-1440",
            "action": {
              "actor": "user",
              "steps": [
                "Open `http://127.0.0.1:8788/d/share-e2e-long#no-such-heading` in a fresh context at 1440x900",
                "Read the response status, `window.scrollY`, the rendered `h1` text and the heading count"
              ]
            },
            "end_state": {
              "must_observe": [
                "response status is `200`",
                "`window.scrollY` is `0`",
                "the page's `h1.reading-title` text is `Edge Inference Cost Curves`",
                "`.typeset h2[id]` count is `14`",
                "`document.getElementById('no-such-heading')` is `null`"
              ],
              "must_not_observe": [
                "a `404` response status",
                "the withdrawn literal `This document is no longer shared.`",
                "`0` rendered headings (a blank page trivially satisfying the no-error claim)",
                "a `window.scrollY` greater than `0`"
              ]
            }
          }
        ]
      },
      "type": "acceptance_criterion",
      "maps_to_ac": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The Latency under batch load anchor's getAttribute('href') is #latency-under-batch-load and its DOM-resolved a.href is <base>/d/share-e2e-long#latency-under-batch-load.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep \"UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "A brand-new empty-storage context opened at that resolved URL lands the heading with rect.top >= 3 and rect.bottom <= 900.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep \"UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "Scrolling that same fresh context to scrollY 0 puts the heading off-screen (rect.top > 900).",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep \"UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "The fresh context shows 14 outline entries and a provenance band matching /[\\d,]+ words/ with a value >= 4200 and the literal 25 min.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep \"UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "With javaScriptEnabled false the first-ever request carries 14 h2 ids, lands the heading in the first viewport, and raises zero page errors.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep \"READ04-005 the deep link lands with JavaScript disabled\""
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "An h3 anchor on /d/share-e2e-plain resolves and lands in a fresh context with the target element's tagName H3.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep \"READ04-005 a subheading deep link lands in a fresh context\""
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "description": "/d/share-e2e-long#no-such-heading returns 200 at scrollY 0 with the title Edge Inference Cost Curves and 14 headings.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-deep-link.spec.ts --project=chromium --grep \"READ04-005 an unknown fragment degrades to the top of the document\""
    },
    {
      "id": "TC-8",
      "type": "test_criterion",
      "description": "The spec contains zero references to navigator.clipboard, and the declared deviation is stated verbatim in its file header.",
      "maps_to_ac": "AC-1",
      "verify": "grep -c 'navigator.clipboard' packages/web/e2e/heading-anchor-deep-link.spec.ts | grep -qx 0 && grep -q 'DECLARED DEVIATION' packages/web/e2e/heading-anchor-deep-link.spec.ts"
    }
  ]
}
-->
