# LIB11-003 — Wire /library/[documentId] to documents.byId: session first, then the device probe, then the real document with assetBase /library/<id>/assets and provenance shared with /d/<token>; not-found at 404 inside the shell, asleep and unauthorized device states named, and the share no-op deleted

> Sprint: [`sprint-11-the-operator-s-reading-column-is-the-stranger-s-page`](./SPRINT.md) · Sequence: 11 · Wave: C
> AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> POINTS: 5 · TYPE: INFRA · PRIORITY: P0
> Status: ✅ Completed

Commit: 199fe5ad31e5be14c3053555692c758bcae5966a
> PROPOSED-BY: nextjs-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 (2026-09-18) · validate_scenario zero violations · projection invariant PASS · rubric 115/115

AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

## BACKGROUND

Mirror app/(app)/library/page.tsx: forward the request headers into createContext and the createTRPCOptionsProxy over appRouter; headers() is awaited outside any try (SHELL07-007 finding). ORDER: (1) session via createContext; null → redirect('/sign-in') (observed today: a cookie-less request with x-holocron-inner-render answers 200 with the stub). (2) An id failing z.uuid() → notFound() with no device hop. (3) device.status first: unreachable → device-unreachable asleep with onRetry=retryDocument; auth_failed → device-unreachable unauthorized (betterauth-planner's correction of this lens's earlier 'redirect' wording). (4) documents.byId: NOT_FOUND → notFound(); any other error → asleep, never not-found. FOUND passes title, markdown=content verbatim, category (null renders no badge text), assetBase `/library/${documentId}/assets`, and provenance from lib/document-body/provenance.ts, extracted from app/(public)/d/[token]/page.tsx:47-52,116-131 and lib/public-reader/unfurl.ts publishedInstantFromArticle so the bands agree: document 12 `2 min · 328 words`, document 18 `12 March 2026 · 25 min · 4,925 words`. DATE TRAP: byId's createdAt/publishedAt arrive as ISO strings while the public ArticleDoc carries createdAt as an epoch number; the shared cascade normalizes both, or document 12's band reads `1 January 1970`. retryDocument revalidates `/library/${documentId}` and opens no device round trip of its own (SHELL08-002). Delete the no-op toggleDocumentShare. The sibling not-found.tsx renders DocumentScreen's not-found state inside the shell. LANE lib11-003-document-states.test.mjs (bun, own private stack, real sign-in): missing uuid and malformed id → 404 with `No document with that id` and no title fragment; own origin stopped → asleep state with no document text, restarted → Retry renders the document at the same URL; device /health answering 403 → unauthorized state, no Retry, no document text, zero redirects; cookie-less + inner-render header → 307 to /sign-in with 0 device requests. Regression: steps 48-50. Proof: gate steps 3, 24-28, 36-39, 45-47 and both flows.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST resolve the session through createContext before any device request, and call device.status before documents.byId.
- NEVER: NEVER map a device failure to notFound() or a device refusal to a /sign-in redirect; never cache the page (no caches.default).
- STRICTLY: STRICTLY the only difference between the operator and public mounts is assetBase; the public /d/[token] provenance band and title stay byte-identical after the extraction.

## SPECIFICATION

**Objective:** Wire /library/[documentId] to real data: session first, then the device probe, then documents.byId, rendering the one DocumentBody with assetBase /library/<id>/assets and provenance shared with the public page, plus named not-found, asleep and unauthorized states, and delete the share no-op.

**Success state:** The lane's five ACs pass against its own private stack; gate steps 24-28 and 36-39 and 45-47 hold on the held stack; regression steps 48-51 print their pinned summaries; `git grep -n toggleDocumentShare -- packages/web/app packages/web/e2e` prints nothing.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **lane_private_stack** (cli): A stack the lane boots and tears down itself, beside (never on) the gate's held stack: documents=19, document_assets=6
  - a run-scoped Postgres 18 cluster (brew --prefix postgresql@18; initdb/pg_ctl under a lane tmp dir) on a random 127.0.0.1 port with a database named exactly holocron_nonprod, seeded by `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json`, which self-reports documents 19 and document_assets 6
  - the real Hono origin (packages/platform/src/index.ts) on a random port with lane-scoped keys, fronted by packages/web/e2e/fixtures/origin-wire-capture.mjs, whose JSONL records the request line (METHOD PATH) of every Worker-to-device request (no bodies), so the lane counts /mcp and /health requests per render
  - a lane-started workerd: `wrangler dev --local --port <random> --persist-to <laneDir>/wrangler-state` from packages/web over the current vinext build, with the binding names the harness provisions (scripts/lib/e2e-web/harness.mjs:700-730) passed as --var with lane values: ORIGIN_BASE_URL = the wire-capture URL, HOLO_KEY_WEB = the lane key, BETTER_AUTH_URL = http://127.0.0.1:<worker port>, AUTH_ALLOW_BOOTSTRAP=1 and the local CF Access placeholders
  - `wrangler d1 migrations apply DB --local --persist-to <laneDir>/wrangler-state`, then the operator bootstrapped through POST /api/auth/sign-up/email and signed in through POST /api/auth/sign-in/email; the cookie jar holds only what Set-Cookie returned (bff-003 precedent)
  - fail closed before any assertion: the vinext build output must be newer than every source file under packages/web/app, components, lib and server, and the first signed-in render must add at least 1 request to THIS lane's wire capture (so a worker that read someone else's bindings aborts the lane instead of passing its zero-delta negatives)
  - the lane never reads or writes packages/web/.dev.vars, never binds 8788 or 14112 and never touches the 55411 gate cluster; teardown kills each child's process group
- **lane_origin_stopped** (cli): The lane's own origin stopped mid-run: its process group SIGTERMed, so its port refuses connections; restarted later with the identical command, keys and database
  - `process.kill(-originPgid, 'SIGTERM')`; a TCP connect to the origin port is refused
  - the restart re-runs the same origin command and waits for GET /health 200
- **zone_refusing_worker** (cli): The lane worker re-booted (same persist dir, same auth secret, so the session survives) with ORIGIN_BASE_URL=https://origin-docs.holocrnlib.com, whose Cloudflare Access front refuses a request without a valid service token
  - the lane re-proves the zone in the same run: `curl -s -o /dev/null -w '%{http_code} %{content_type}' https://origin-docs.holocrnlib.com/health` prints `403 text/html` plus a charset; any other answer fails the leg, never skips it (SHELL08-002 AC-4 precedent)
- **lane_chromium** (ui_flow): Real chromium launched inside the lane (`const { chromium } = await import('@playwright/test')`, SHELL08-002 AC-3 precedent), signed in through the lane worker's real /sign-in form
  - [data-testid="sign-in-form"] with the lane's bootstrapped credential; no cookie injection

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — documents 12 and 18 render from real device data with the public page's provenance band

**GIVEN** lane_private_stack is up and the operator is signed in  
**WHEN** documents 12 and 18 are opened at /library/<id> and their public pages at /d/<token> on the same worker  
**THEN** both answer 200 private/no-store with the reading column, the h1, figures under /library/<id>/assets, and provenance band text equal to the public page's (`2 min · 328 words`; `12 March 2026 · 25 min · 4,925 words`), after one device.status probe and a non-zero /mcp hop per render

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs` |
| Test function | `LIB11-003 AC-1 documents 12 and 18 render from real device data with the public page's provenance band` |
| Tier | `integration` |
| Verification service | lane-owned private stack: PG18 + real seed CLI, real origin + wire capture, lane workerd, real /api/auth, real chromium, real Access front |
| Surface policy | `None` |
| Verify | `bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t "LIB11-003 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: lane-owned private stack: PG18 + real seed CLI, real origin + wire capture, lane workerd, real /api/auth, real chromium, real Access front
- **negative control** — would fail if:
  - the page still renders the static stub (today: `This document could not be found.` for every id)
  - the operator mount reuses the public assetBase or forks DocumentBody, so img srcs are not under /library/<id>/assets
  - the date cascade reads an ISO string as the epoch-number field, so document 12's band reads `1 January 1970`
  - the page is cached (no `no-store`) or disconnected from the device (a /mcp delta of 0 for a found document)
- **evidence**: api_response (capture required: True)
- **case 1** — start `lane_private_stack` · actor: api_client
  - step: GET /library/00000000-0000-4000-8000-b0000000000c with the lane cookie jar
  - step: GET /d/share-e2e-figures cookie-less on the same lane worker
  - must_observe: status `200` with Cache-Control containing `private` and `no-store`
  - must_observe: `data-testid="document-reading-column"` and `<h1 class="reading-title">Edge Inference Cost Curves</h1>`
  - must_observe: band text `2 min · 328 words` and `ai-roi`
  - must_observe: `3` img srcs under `/library/00000000-0000-4000-8000-b0000000000c/assets/` and `2` under `/article/share-e2e-figures/assets/`
  - must_observe: the operator band's date label equal to the public band's date label
  - must_observe: a /mcp request delta of at least `1` and a /health delta of exactly `1` on the wire capture for the render
  - must_not_observe: `This document could not be found.`
  - must_not_observe: `1 January 1970`
  - must_not_observe: a `Share publicly` switch or `Ask about this` text
  - must_not_observe: an img src under /d/share-e2e-figures/assets on the operator page
  - must_not_observe: an empty .typeset (no figures)
- **case 2** — start `lane_private_stack` · actor: api_client
  - step: GET /library/00000000-0000-4000-8000-b00000000012 with the lane cookie jar
  - step: GET /d/share-e2e-long cookie-less
  - must_observe: status `200`
  - must_observe: band text `12 March 2026` and `25 min · 4,925 words` and `research` on the operator page, the same strings on the public page
  - must_observe: `14` `<h2` elements inside `.typeset`
  - must_not_observe: `This document could not be found.`
  - must_not_observe: an empty .typeset (no words)

</details>

### AC-2 — a missing, malformed or out-of-archive id answers 404 with the not-found state inside the shell

**GIVEN** lane_private_stack is up and the operator is signed in  
**WHEN** an absent uuid, a malformed id and a seeded conversation id are opened  
**THEN** each answers 404 with the not-found state inside the shell and no title or body fragment; the malformed id reaches the device 0 times

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs` |
| Test function | `LIB11-003 AC-2 a missing, malformed or out-of-archive id answers 404 with the not-found state inside the shell` |
| Tier | `integration` |
| Verification service | lane-owned private stack: PG18 + real seed CLI, real origin + wire capture, lane workerd, real /api/auth, real chromium, real Access front |
| Surface policy | `None` |
| Verify | `bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t "LIB11-003 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: lane-owned private stack: PG18 + real seed CLI, real origin + wire capture, lane workerd, real /api/auth, real chromium, real Access front
- **negative control** — would fail if:
  - notFound() is never called, so a missing id answers 200 (today's stub) or an empty column
  - a malformed id is sent to the device instead of being refused first
  - the not-found state leaks a title or body fragment, or renders outside the shell
  - a device failure is mapped to not-found
- **evidence**: api_response (capture required: True)
- **case 1** — start `lane_private_stack` · actor: api_client
  - step: GET /library/00000000-0000-4000-8000-b000000000ff with the lane cookie jar
  - must_observe: status `404`
  - must_observe: `No document with that id` and `It may have been rebuilt under a new id by a later run.`
  - must_observe: a `Back to the Library` link with `href="/library"`
  - must_observe: the shell's navigation links (`href="/chats"`)
  - must_observe: a /mcp request delta of at least `1` (the device was asked)
  - must_not_observe: status 200 with `This document could not be found.`
  - must_not_observe: `Edge Inference Cost Curves`
  - must_not_observe: `data-testid="document-reading-column"` (an empty column)
- **case 2** — start `lane_private_stack` · actor: api_client
  - step: GET /library/not-a-document-id with the lane cookie jar
  - must_observe: status `404`
  - must_observe: `No document with that id`
  - must_observe: `0` requests to /mcp and `0` to /health on the wire for this render
  - must_not_observe: any device request for the malformed id
  - must_not_observe: an empty 200 page
- **case 3** — start `lane_private_stack` · actor: api_client
  - step: read `SELECT id FROM conversations ORDER BY id LIMIT 1` from the lane cluster
  - step: GET /library/<that conversation id> with the lane cookie jar
  - must_observe: status `404`
  - must_observe: `No document with that id`
  - must_not_observe: the conversation's title or preview text
  - must_not_observe: no shell navigation (a bare page)

</details>

### AC-3 — an unreachable device renders the named asleep state and one Retry restores the document at the same URL

**GIVEN** lane_private_stack is up and its origin is then stopped (lane_origin_stopped)  
**WHEN** /library/00000000-0000-4000-8000-b00000000012 is opened, the origin restarts, and Retry is clicked once in lane_chromium  
**THEN** the named asleep banner renders with no document text, then one Retry renders the full document at the same URL within 10s

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs` |
| Test function | `LIB11-003 AC-3 an unreachable device renders the named asleep state and one Retry restores the document at the same URL` |
| Tier | `integration` |
| Verification service | lane-owned private stack: PG18 + real seed CLI, real origin + wire capture, lane workerd, real /api/auth, real chromium, real Access front |
| Surface policy | `None` |
| Verify | `bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t "LIB11-003 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: lane-owned private stack: PG18 + real seed CLI, real origin + wire capture, lane workerd, real /api/auth, real chromium, real Access front
- **negative control** — would fail if:
  - a device failure renders an empty column or the not-found copy instead of the named asleep state
  - Retry is a no-op or navigates away, so the document never returns at the same URL
  - the page caches the failed render (no no-store), so Retry shows the banner again
- **evidence**: screenshot (capture required: True)
- **case 1** — start `lane_origin_stopped` · actor: api_client
  - step: GET /library/00000000-0000-4000-8000-b00000000012 with the lane cookie jar while the lane origin is stopped
  - must_observe: the banner `your holocron is asleep` and `Everything here needs the device. Nothing has been lost.`
  - must_observe: a `[data-testid="device-retry"]` control named `Retry`
  - must_not_observe: `No document with that id`
  - must_not_observe: `Edge Inference Cost Curves` or any band text (an empty document)
  - must_not_observe: `data-testid="document-reading-column"`
- **case 2** — start `lane_chromium` · actor: user
  - step: with the origin stopped, open /library/00000000-0000-4000-8000-b00000000012 in chromium and see the banner
  - step: restart the lane origin
  - step: click `Retry` once
  - must_observe: within `10` s the h1 `Edge Inference Cost Curves` and band text `25 min · 4,925 words`
  - must_observe: page.url() still ends `/library/00000000-0000-4000-8000-b00000000012`
  - must_observe: exactly `1` Retry click
  - must_not_observe: the banner still shown after Retry
  - must_not_observe: a navigation to /library or /sign-in
  - must_not_observe: an empty reading column

</details>

### AC-4 — a device that refuses the Worker renders the unauthorized state with no redirect

**GIVEN** zone_refusing_worker serves the lane (the real Access front answers 403)  
**WHEN** /library/00000000-0000-4000-8000-b00000000012 is opened with a valid session  
**THEN** the named unauthorized state renders with no Retry, no document text and no redirect

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs` |
| Test function | `LIB11-003 AC-4 a device that refuses the Worker renders the unauthorized state with no redirect` |
| Tier | `integration` |
| Verification service | lane-owned private stack: PG18 + real seed CLI, real origin + wire capture, lane workerd, real /api/auth, real chromium, real Access front |
| Surface policy | `None` |
| Verify | `bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t "LIB11-003 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: lane-owned private stack: PG18 + real seed CLI, real origin + wire capture, lane workerd, real /api/auth, real chromium, real Access front
- **negative control** — would fail if:
  - auth_failed is mapped to a /sign-in redirect (a loop: signing in cannot fix the Worker's own key) or to the asleep state
  - the refusal is rendered as not-found or an empty column
  - a mocked or stubbed 403 stands in for the real Access front
- **evidence**: api_response (capture required: True)
- **case 1** — start `zone_refusing_worker` · actor: api_client
  - step: prove the zone's `403 text/html` on /health with curl
  - step: GET /library/00000000-0000-4000-8000-b00000000012 with the lane cookie jar on the re-booted worker
  - must_observe: the banner `your holocron is asking you to sign in again`
  - must_observe: status neither `301`, `302`, `303`, `307` nor `308` and no Location header
  - must_observe: `0` `[data-testid="device-retry"]` controls
  - must_not_observe: a redirect to /sign-in
  - must_not_observe: `your holocron is asleep`
  - must_not_observe: `Edge Inference Cost Curves` (no document text may render)

</details>

### AC-5 — no valid session is sent to sign-in before any device request

**GIVEN** lane_private_stack is up  
**WHEN** /library/00000000-0000-4000-8000-b0000000000c is requested with no cookie plus `x-holocron-inner-render: 1`, and with a forged session cookie  
**THEN** each answers 307 to /sign-in with no document or not-found text and 0 device requests

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs` |
| Test function | `LIB11-003 AC-5 no valid session is sent to sign-in before any device request` |
| Tier | `integration` |
| Verification service | lane-owned private stack: PG18 + real seed CLI, real origin + wire capture, lane workerd, real /api/auth, real chromium, real Access front |
| Surface policy | `None` |
| Verify | `bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t "LIB11-003 AC-5"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: lane-owned private stack: PG18 + real seed CLI, real origin + wire capture, lane workerd, real /api/auth, real chromium, real Access front
- **negative control** — would fail if:
  - the page trusts the proxy's cookie-presence gate, so a request carrying `x-holocron-inner-render: 1` renders (today: 200 with the stub)
  - the page probes the device before resolving the session, so an anonymous request costs a /health or /mcp hop
  - an invalid session renders the not-found copy, telling a real id from a missing one
- **evidence**: api_response (capture required: True)
- **case 1** — start `lane_private_stack` · actor: api_client
  - step: GET /library/00000000-0000-4000-8000-b0000000000c with no cookie and header `x-holocron-inner-render: 1`
  - must_observe: status `307` with Location `/sign-in`
  - must_observe: `0` requests to /mcp and `0` to /health on the wire
  - must_not_observe: an empty 200 page (status 200)
  - must_not_observe: `No document with that id` or `Edge Inference Cost Curves` in the body
  - must_not_observe: a non-zero device request count
- **case 2** — start `lane_private_stack` · actor: api_client
  - step: GET /library/00000000-0000-4000-8000-b0000000000c with `Cookie: better-auth.session_token=forged.not-a-session`
  - must_observe: status `307` with Location `/sign-in`
  - must_observe: `0` requests to /mcp and `0` to /health on the wire
  - must_not_observe: `Seeded evaluation chart` in the body
  - must_not_observe: an empty 200 page with no redirect
  - must_not_observe: a non-zero device request count

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | Every operator page response the lane receives carries a Cache-Control header containing `private` and `no-store`, and none carries x-holocron-cache. | AC-1 | `bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t "LIB11-003 AC-1"` |
| TC-2 | A malformed id adds 0 requests to /mcp and 0 to /health (refused before any device request); an absent uuid adds at least 1 /mcp request. | AC-2 | `bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t "LIB11-003 AC-2"` |
| TC-3 | Retry is clicked exactly once and the URL is unchanged after the document returns. | AC-3 | `bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t "LIB11-003 AC-3"` |
| TC-4 | The refusal leg re-proves `403 text/html` from the real zone in the same run and fails, never skips, on any other answer. | AC-4 | `bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t "LIB11-003 AC-4"` |
| TC-5 | Both no-session requests add 0 requests to /mcp and 0 to /health on the lane's wire capture. | AC-5 | `bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t "LIB11-003 AC-5"` |

## READING LIST (canonical pattern first)

- `.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/SPRINT.md` :TESTING-GATE steps 24-28, 36-39, 45-51 — the pinned status codes, copy and bands this page must produce
- `packages/web/app/(app)/library/page.tsx` :1-140 — PRIMARY PATTERN: headers into createContext, the server tRPC proxy, device.status first and the named states
- `packages/web/app/(app)/layout.tsx` :60-100 — why the page must check the session itself: no cookie renders children without chrome
- `packages/web/server/trpc/context.ts` :40-54 — createContext: the fail-closed session resolver
- `packages/web/app/(public)/d/[token]/page.tsx` :47-52, 116-131 — the word count, reading time and UTC en-GB label to extract
- `packages/web/lib/public-reader/unfurl.ts` :35-60 — publishedInstantFromArticle: createdAt is a number there (the date trap)
- `packages/web/server/device/status.ts` :60-110 — the unreachable and auth_failed states the page consumes
- `packages/web/e2e/sprint-08/shell08-002-surfaces.test.mjs` :1-80, 451-600 — the Retry chromium leg and the real-zone 403 leg
- `packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs` :1-260 — private cluster, seed CLI, origin, wire capture and sign-up/sign-in boot
- `packages/web/components/screens/DocumentScreen.tsx` :whole file (after DESIGN11-001) — the three state props this page passes

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/web/app/(app)/library/[documentId]/page.tsx (MODIFY)`
- `packages/web/app/(app)/library/[documentId]/not-found.tsx (NEW)`
- `packages/web/app/(app)/library/[documentId]/actions.ts (MODIFY — delete the no-op toggleDocumentShare; add retryDocument)`
- `packages/web/lib/document-body/provenance.ts (NEW)`
- `packages/web/app/(public)/d/[token]/page.tsx (MODIFY — import the shared helpers; output byte-identical)`
- `packages/web/next.config.ts (MODIFY — add Cache-Control: private, no-store header entries for the operator page sources the routing contract pins: /library/:documentId, /library, /chats, /chats/:conversationId)`
- `packages/web/proxy.ts (MODIFY — one change: the operator pass-through's NextResponse.next() gains { headers: new Headers({ "Cache-Control": "private, no-store" }) }; middleware headers own Cache-Control via set() semantics, and the proxy matcher already covers /library/:path* and /chats/:path*)`
- `packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs (NEW)`
- `.tmp/LIB11-003/** (NEW)`

**WRITE-PROHIBITED:**

- packages/web/components/**
- packages/web/server/**
- packages/web/app/(app)/library/actions.ts
- packages/web/lib/public-reader/origin.ts

**SUPERSEDES:** —

## CAPABILITY CHAIN

- touches: CAP-EDGE-01, CAP-AUTH-03, CAP-BFF-05
- provides:
  - the operator mount of DocumentBody with assetBase /library/<id>/assets
  - lib/document-body/provenance.ts (word count, reading time, UTC en-GB label, published-instant cascade) shared by both mounts
- consumes:
  - LIB11-001 documents.byId
  - LIB11-002 asset route (path contract)
  - DESIGN11-001 DocumentScreen states
  - device.status (SHELL08)
  - createContext

**Boundary contracts:**

- the operator mount differs from the public mount ONLY by assetBase; public /d/[token] output byte-identical after the extraction
- session FIRST via createContext: null (absent, forged, or the proxy skipped by x-holocron-inner-render) → redirect('/sign-in') before any device hop, never notFound()
- device.status auth_failed → the named unauthorized device state, never a /sign-in redirect (signing in cannot fix the Worker's own key; it would loop)
- NOT_FOUND or a malformed id → notFound() → HTTP 404 with the not-found state; TIMEOUT/SERVICE_UNAVAILABLE/BAD_GATEWAY → the asleep state, never not-found
- private, no-store; never caches.default
- ADDED: the lane never reads or writes packages/web/.dev.vars, ports 8788/14112 or the gate's 55411 cluster, and proves its worker reaches its own origin (a non-zero wire delta on the first signed-in render) before trusting any zero-delta negative
- ADDED: the date label comes from ONE cascade in lib/document-body/provenance.ts that accepts an ISO string or an epoch number, so the operator band (byId ISO strings) and the public band (ArticleDoc epoch createdAt) are computed by the same code
- ADDED: the unauthorized leg uses the real Cloudflare Access front (SHELL08-002 AC-4 precedent) and re-proves its 403 in the same run; it never stubs a refusal

## DESIGN / CODE PATTERN

**References:**

- .spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/SPRINT.md (steps 24-28, 36-39, 45-51)
- .spec/prds/web-client/10-technical-requirements/10-routing.md:60,76
- .spec/scenarios/UC-LIB-03/a-document-id-that-is-not-in-the-archive-does-not-open-a-blank-column.scenario.md
- .spec/scenarios/UC-LIB-03/a-sleeping-device-does-not-become-a-document-with-nothing-in-it.scenario.md

**Interaction notes:**

- PAGE ORDER: await headers() outside any try -> createContext(new Request(url, { headers })) -> no session: redirect('/sign-in') -> !z.uuid().safeParse(id).success: notFound() -> device.status: unreachable -> DocumentScreen device-unreachable asleep with onRetry=retryDocument.bind(null, id); auth_failed -> device-unreachable unauthorized -> documents.byId: NOT_FOUND -> notFound(); any other TRPCError -> asleep -> FOUND -> DocumentScreen document state. not-found.tsx renders DocumentScreen's not-found state inside the shell. LANE ORDER: boot lane_private_stack -> sign up/in -> AC-5 (no-session) and AC-1/AC-2 on the healthy stack, each reading the wire delta around its request -> AC-3 (stop origin, GET, chromium leg, restart) -> AC-4 last (re-boot the worker at the zone). Evidence JSON under .tmp/LIB11-003/<cycle>/. TRAPS: (1) bun test -t runs one AC, so beforeAll boots the stack per invocation; keep boot idempotent and tear down by process group in afterAll; (2) the page's redirect must come before device.status, or the no-session wire delta is 1 /health; (3) Next may render the layout and the page concurrently, so the page cannot rely on the layout's session redirect.

**Pattern:** Server-component page on the server tRPC proxy with device.status first (SHELL08-002 /library)

**Pattern source:** `packages/web/app/(app)/library/page.tsx:39-110`

**Anti-pattern:** Reading the session with a raw getAuth().api.getSession; trusting the proxy gate; mapping auth_failed to redirect('/sign-in'); a second copy of the reading-time or date formatting; caching the page.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify before changing product code and capture the failure (tdd_mode `red_first`).
2. GREEN: implement within WRITE-ALLOWED only; iterate until every AC's scenario must_observe holds against REAL services and must_not_observe is absent.
3. REFACTOR: keep the boundary contracts; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- **RED at the wave-C base**: `bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t "LIB11-003 AC-1" ; bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t "LIB11-003 AC-2" ; bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t "LIB11-003 AC-3" ; bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t "LIB11-003 AC-4" ; bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t "LIB11-003 AC-5"  (output captured to .tmp/LIB11-003/red/)` — AC-1..AC-4 fail on `This document could not be found.`; AC-5's inner-render leg fails on status 200; the forged-cookie leg already passes (regression guard)
- **GREEN (lane)**: `bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs` — exit 0 and `5 pass` / `0 fail`
- **Held-stack gate steps**: `gate steps 24, 26-28, 36-39, 45-47 exactly as SPRINT.md writes them` — the literal outputs those steps pin
- **Regression: sprint-07 auth boundary (step 48)**: `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_OPERATOR_EMAIL=operator@holocron.local E2E_OPERATOR_PASSWORD=holocron-e2e-operator pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/auth-gate.spec.ts packages/web/e2e/sprint-07/edge07-public-cache-boundary.spec.ts --project=chromium` — `3 passed`
- **Regression: public renderer and byte identity (step 49)**: `` gate step 49's command; plus curl the `[data-provenance-band]` and `.reading-title` HTML of /d/share-e2e-figures and /d/share-e2e-long on the held stack at this task's base and head and diff them `` — `17 passed`; the diff is empty
- **Regression: sprint-07 sign-in and design render contract (steps 50-51)**: `gate steps 50 and 51 exactly as SPRINT.md writes them` — `1 passed`; `0 fail`
- **No-op deleted**: `git grep -n toggleDocumentShare -- packages/web/app packages/web/e2e` — no output
- **Web pre-commit**: `cd packages/web && pnpm biome check && pnpm typecheck && pnpm fallow:boundaries && pnpm verify:public-tree` — exit 0
- **scope**: `git diff --name-only` must be a subset of WRITE-ALLOWED

## AGENT ASSIGNMENT

- planner: nextjs-planner · implementer: nextjs-implementer · reviewer: nextjs-reviewer
- rationale: A Next.js App Router Server Component, its sibling not-found.tsx and a retry action, using the server-side tRPC caller pattern /library/page.tsx established.

## EVIDENCE GATES

- requires_tests: True · requires_red_evidence: True · requires_seeded_evidence: True

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe observed; must_not_observe absent.
- Boundary contracts upheld; no stub, mock, or synthetic success on any path.
- Scope: `git diff --name-only` ⊆ WRITE-ALLOWED.

## DEPENDENCIES

- depends_on: LIB11-001, LIB11-002, DESIGN11-001 · blocks: LIB11-004, LIB11-005, EDGE11-001

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/nextjs-rules/README.md
- ~/Projects/brain/docs/nextjs-testing-rules/README.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

- human_test_hook: operator-opens-document-from-library-row

## Amendments

- **Revise — ask-1 (2026-09-18).** Source: blocked report cycle 1 at checkpoint commit `013ff8ae1259327302cf1f7f0d5d6ce4a8d89789` on branch `kb-run-sprint/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/LIB11-003`; the two qualifying decisions are recorded in sprint state under `ask-1`. Two authorized changes; no criterion is weakened:
  - **Item 0 — next.config.ts granted.** AC-1/TC-1 demand `Cache-Control` containing `private` and `no-store` on operator page responses, but vinext's dynamic-page policy emits `no-store, must-revalidate` with no `private` directive, and the only app-level stamping mechanism is `packages/web/next.config.ts` `headers()` — the exact precedent already serving `/d/:token`. WRITE-ALLOWED now includes `packages/web/next.config.ts (MODIFY)`, scoped to adding `Cache-Control: private, no-store` header entries for the operator page sources the routing contract's cache-posture rows pin: `/library/:documentId` (this task's surface), plus `/library`, `/chats` and `/chats/:conversationId` in the same spirit — their contract rows are equally unimplemented. The `/` and `/sign-in` rows stay outside this grant. AC-1 and TC-1 are unchanged: the fix is the grant, not the criterion.
  - **Item 1 — no-op-delete verifier rescoped.** The success-state verifier was unsatisfiable inside the task's scope: the delete is real, but two prohibited files carry the name in prose (`packages/web/components/screens/DocumentScreen.tsx:60`; `packages/web/design/build-plan.md:504-505`). The verifier — the Success-state phrase and the **No-op deleted** gate — is rescoped to the delete's real surface, `git grep -n toggleDocumentShare -- packages/web/app packages/web/e2e`, and is kept, not deleted; its assertion (no output) is unchanged.
  - Everything else — the objective, the owned gate flows, the requirements, the RED/GREEN protocol, and every other verify command — is byte-identical to the originally published task.
- **Revise — ask-3 (2026-09-18).** Source: blocked report cycle 2 at checkpoint commit `b68d4a8ae7e6081d0f3d705a47169a068d9a9022`; the qualifying decision is recorded in sprint state under `ask-3`. One authorized change; no criterion is weakened:
  - **Item 0 — proxy.ts granted.** Cycle 2 landed the ask-1 amendment faithfully (`next.config.ts` carries the four `private, no-store` entries, verifiably baked into the worker bundle) and then proved that granted mechanism cannot reach AC-1/TC-1 on vinext 1.0.0-beta.8: the page finalization path (app-rsc-handler.js) never passes `overwriteExisting` for cache-control, so `applyConfigHeadersToResponse` suppresses the config value whenever the framework already stamped a dynamic policy — and every operator page is dynamic by its own session read. The working stamping site is `packages/web/proxy.ts:255`, the operator pass-through `NextResponse.next()`, which becomes `NextResponse.next({ headers: new Headers({ "Cache-Control": "private, no-store" }) })` — middleware headers own Cache-Control via set() semantics, and the proxy matcher already covers `/library/:path*` and `/chats/:path*`. WRITE-ALLOWED now includes `packages/web/proxy.ts (MODIFY)` scoped to that one stamp, and WRITE-PROHIBITED drops its `packages/web/proxy.ts` line accordingly. The `next.config.ts` entries stay as the routing contract's documented posture — inert on this vinext version; they take effect the moment an override path exists. AC-1 and TC-1 are unchanged: the fix is the grant, not the criterion.
  - Everything else — including the ask-1 amendments above — is byte-identical to the published task (cb91e380).

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LIB11-003",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "lane_private_stack": {
   "description": "A stack the lane boots and tears down itself, beside (never on) the gate's held stack: documents=19, document_assets=6",
   "seed_method": "cli",
   "records": [
    "a run-scoped Postgres 18 cluster (brew --prefix postgresql@18; initdb/pg_ctl under a lane tmp dir) on a random 127.0.0.1 port with a database named exactly holocron_nonprod, seeded by `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json`, which self-reports documents 19 and document_assets 6",
    "the real Hono origin (packages/platform/src/index.ts) on a random port with lane-scoped keys, fronted by packages/web/e2e/fixtures/origin-wire-capture.mjs, whose JSONL records the request line (METHOD PATH) of every Worker-to-device request (no bodies), so the lane counts /mcp and /health requests per render",
    "a lane-started workerd: `wrangler dev --local --port <random> --persist-to <laneDir>/wrangler-state` from packages/web over the current vinext build, with the binding names the harness provisions (scripts/lib/e2e-web/harness.mjs:700-730) passed as --var with lane values: ORIGIN_BASE_URL = the wire-capture URL, HOLO_KEY_WEB = the lane key, BETTER_AUTH_URL = http://127.0.0.1:<worker port>, AUTH_ALLOW_BOOTSTRAP=1 and the local CF Access placeholders",
    "`wrangler d1 migrations apply DB --local --persist-to <laneDir>/wrangler-state`, then the operator bootstrapped through POST /api/auth/sign-up/email and signed in through POST /api/auth/sign-in/email; the cookie jar holds only what Set-Cookie returned (bff-003 precedent)",
    "fail closed before any assertion: the vinext build output must be newer than every source file under packages/web/app, components, lib and server, and the first signed-in render must add at least 1 request to THIS lane's wire capture (so a worker that read someone else's bindings aborts the lane instead of passing its zero-delta negatives)",
    "the lane never reads or writes packages/web/.dev.vars, never binds 8788 or 14112 and never touches the 55411 gate cluster; teardown kills each child's process group"
   ]
  },
  "lane_origin_stopped": {
   "description": "The lane's own origin stopped mid-run: its process group SIGTERMed, so its port refuses connections; restarted later with the identical command, keys and database",
   "seed_method": "cli",
   "records": [
    "`process.kill(-originPgid, 'SIGTERM')`; a TCP connect to the origin port is refused",
    "the restart re-runs the same origin command and waits for GET /health 200"
   ]
  },
  "zone_refusing_worker": {
   "description": "The lane worker re-booted (same persist dir, same auth secret, so the session survives) with ORIGIN_BASE_URL=https://origin-docs.holocrnlib.com, whose Cloudflare Access front refuses a request without a valid service token",
   "seed_method": "cli",
   "records": [
    "the lane re-proves the zone in the same run: `curl -s -o /dev/null -w '%{http_code} %{content_type}' https://origin-docs.holocrnlib.com/health` prints `403 text/html` plus a charset; any other answer fails the leg, never skips it (SHELL08-002 AC-4 precedent)"
   ]
  },
  "lane_chromium": {
   "description": "Real chromium launched inside the lane (`const { chromium } = await import('@playwright/test')`, SHELL08-002 AC-3 precedent), signed in through the lane worker's real /sign-in form",
   "seed_method": "ui_flow",
   "records": [
    "[data-testid=\"sign-in-form\"] with the lane's bootstrapped credential; no cookie injection"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN lane_private_stack is up and the operator is signed in WHEN documents 12 and 18 are opened at /library/<id> and their public pages at /d/<token> on the same worker THEN both answer 200 private/no-store with the reading column, the h1, figures under /library/<id>/assets, and provenance band text equal to the public page's (`2 min · 328 words`; `12 March 2026 · 25 min · 4,925 words`), after one device.status probe and a non-zero /mcp hop per render",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs",
   "test_function": "LIB11-003 AC-1 documents 12 and 18 render from real device data with the public page's provenance band",
   "verify": "bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t \"LIB11-003 AC-1\"",
   "test_tier": "integration",
   "verification_service": "lane-owned private stack: PG18 + real seed CLI, real origin + wire capture, lane workerd, real /api/auth, real chromium, real Access front",
   "unit_test_justified": null,
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "lane-owned private stack: PG18 + real seed CLI, real origin + wire capture, lane workerd, real /api/auth, real chromium, real Access front",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the page still renders the static stub (today: `This document could not be found.` for every id)",
      "the operator mount reuses the public assetBase or forks DocumentBody, so img srcs are not under /library/<id>/assets",
      "the date cascade reads an ISO string as the epoch-number field, so document 12's band reads `1 January 1970`",
      "the page is cached (no `no-store`) or disconnected from the device (a /mcp delta of 0 for a found document)"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "lane_private_stack",
      "action": {
       "actor": "api_client",
       "steps": [
        "GET /library/00000000-0000-4000-8000-b0000000000c with the lane cookie jar",
        "GET /d/share-e2e-figures cookie-less on the same lane worker"
       ]
      },
      "end_state": {
       "must_observe": [
        "status `200` with Cache-Control containing `private` and `no-store`",
        "`data-testid=\"document-reading-column\"` and `<h1 class=\"reading-title\">Edge Inference Cost Curves</h1>`",
        "band text `2 min · 328 words` and `ai-roi`",
        "`3` img srcs under `/library/00000000-0000-4000-8000-b0000000000c/assets/` and `2` under `/article/share-e2e-figures/assets/`",
        "the operator band's date label equal to the public band's date label",
        "a /mcp request delta of at least `1` and a /health delta of exactly `1` on the wire capture for the render"
       ],
       "must_not_observe": [
        "`This document could not be found.`",
        "`1 January 1970`",
        "a `Share publicly` switch or `Ask about this` text",
        "an img src under /d/share-e2e-figures/assets on the operator page",
        "an empty .typeset (no figures)"
       ]
      }
     },
     {
      "start_ref": "lane_private_stack",
      "action": {
       "actor": "api_client",
       "steps": [
        "GET /library/00000000-0000-4000-8000-b00000000012 with the lane cookie jar",
        "GET /d/share-e2e-long cookie-less"
       ]
      },
      "end_state": {
       "must_observe": [
        "status `200`",
        "band text `12 March 2026` and `25 min · 4,925 words` and `research` on the operator page, the same strings on the public page",
        "`14` `<h2` elements inside `.typeset`"
       ],
       "must_not_observe": [
        "`This document could not be found.`",
        "an empty .typeset (no words)"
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
   "description": "GIVEN lane_private_stack is up and the operator is signed in WHEN an absent uuid, a malformed id and a seeded conversation id are opened THEN each answers 404 with the not-found state inside the shell and no title or body fragment; the malformed id reaches the device 0 times",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs",
   "test_function": "LIB11-003 AC-2 a missing, malformed or out-of-archive id answers 404 with the not-found state inside the shell",
   "verify": "bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t \"LIB11-003 AC-2\"",
   "test_tier": "integration",
   "verification_service": "lane-owned private stack: PG18 + real seed CLI, real origin + wire capture, lane workerd, real /api/auth, real chromium, real Access front",
   "unit_test_justified": null,
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "lane-owned private stack: PG18 + real seed CLI, real origin + wire capture, lane workerd, real /api/auth, real chromium, real Access front",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "notFound() is never called, so a missing id answers 200 (today's stub) or an empty column",
      "a malformed id is sent to the device instead of being refused first",
      "the not-found state leaks a title or body fragment, or renders outside the shell",
      "a device failure is mapped to not-found"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "lane_private_stack",
      "action": {
       "actor": "api_client",
       "steps": [
        "GET /library/00000000-0000-4000-8000-b000000000ff with the lane cookie jar"
       ]
      },
      "end_state": {
       "must_observe": [
        "status `404`",
        "`No document with that id` and `It may have been rebuilt under a new id by a later run.`",
        "a `Back to the Library` link with `href=\"/library\"`",
        "the shell's navigation links (`href=\"/chats\"`)",
        "a /mcp request delta of at least `1` (the device was asked)"
       ],
       "must_not_observe": [
        "status 200 with `This document could not be found.`",
        "`Edge Inference Cost Curves`",
        "`data-testid=\"document-reading-column\"` (an empty column)"
       ]
      }
     },
     {
      "start_ref": "lane_private_stack",
      "action": {
       "actor": "api_client",
       "steps": [
        "GET /library/not-a-document-id with the lane cookie jar"
       ]
      },
      "end_state": {
       "must_observe": [
        "status `404`",
        "`No document with that id`",
        "`0` requests to /mcp and `0` to /health on the wire for this render"
       ],
       "must_not_observe": [
        "any device request for the malformed id",
        "an empty 200 page"
       ]
      }
     },
     {
      "start_ref": "lane_private_stack",
      "action": {
       "actor": "api_client",
       "steps": [
        "read `SELECT id FROM conversations ORDER BY id LIMIT 1` from the lane cluster",
        "GET /library/<that conversation id> with the lane cookie jar"
       ]
      },
      "end_state": {
       "must_observe": [
        "status `404`",
        "`No document with that id`"
       ],
       "must_not_observe": [
        "the conversation's title or preview text",
        "no shell navigation (a bare page)"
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
   "description": "GIVEN lane_private_stack is up and its origin is then stopped (lane_origin_stopped) WHEN /library/00000000-0000-4000-8000-b00000000012 is opened, the origin restarts, and Retry is clicked once in lane_chromium THEN the named asleep banner renders with no document text, then one Retry renders the full document at the same URL within 10s",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs",
   "test_function": "LIB11-003 AC-3 an unreachable device renders the named asleep state and one Retry restores the document at the same URL",
   "verify": "bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t \"LIB11-003 AC-3\"",
   "test_tier": "integration",
   "verification_service": "lane-owned private stack: PG18 + real seed CLI, real origin + wire capture, lane workerd, real /api/auth, real chromium, real Access front",
   "unit_test_justified": null,
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "lane-owned private stack: PG18 + real seed CLI, real origin + wire capture, lane workerd, real /api/auth, real chromium, real Access front",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "a device failure renders an empty column or the not-found copy instead of the named asleep state",
      "Retry is a no-op or navigates away, so the document never returns at the same URL",
      "the page caches the failed render (no no-store), so Retry shows the banner again"
     ]
    },
    "evidence": {
     "artifact_type": "screenshot",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "lane_origin_stopped",
      "action": {
       "actor": "api_client",
       "steps": [
        "GET /library/00000000-0000-4000-8000-b00000000012 with the lane cookie jar while the lane origin is stopped"
       ]
      },
      "end_state": {
       "must_observe": [
        "the banner `your holocron is asleep` and `Everything here needs the device. Nothing has been lost.`",
        "a `[data-testid=\"device-retry\"]` control named `Retry`"
       ],
       "must_not_observe": [
        "`No document with that id`",
        "`Edge Inference Cost Curves` or any band text (an empty document)",
        "`data-testid=\"document-reading-column\"`"
       ]
      }
     },
     {
      "start_ref": "lane_chromium",
      "action": {
       "actor": "user",
       "steps": [
        "with the origin stopped, open /library/00000000-0000-4000-8000-b00000000012 in chromium and see the banner",
        "restart the lane origin",
        "click `Retry` once"
       ]
      },
      "end_state": {
       "must_observe": [
        "within `10` s the h1 `Edge Inference Cost Curves` and band text `25 min · 4,925 words`",
        "page.url() still ends `/library/00000000-0000-4000-8000-b00000000012`",
        "exactly `1` Retry click"
       ],
       "must_not_observe": [
        "the banner still shown after Retry",
        "a navigation to /library or /sign-in",
        "an empty reading column"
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
   "description": "GIVEN zone_refusing_worker serves the lane (the real Access front answers 403) WHEN /library/00000000-0000-4000-8000-b00000000012 is opened with a valid session THEN the named unauthorized state renders with no Retry, no document text and no redirect",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs",
   "test_function": "LIB11-003 AC-4 a device that refuses the Worker renders the unauthorized state with no redirect",
   "verify": "bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t \"LIB11-003 AC-4\"",
   "test_tier": "integration",
   "verification_service": "lane-owned private stack: PG18 + real seed CLI, real origin + wire capture, lane workerd, real /api/auth, real chromium, real Access front",
   "unit_test_justified": null,
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "lane-owned private stack: PG18 + real seed CLI, real origin + wire capture, lane workerd, real /api/auth, real chromium, real Access front",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "auth_failed is mapped to a /sign-in redirect (a loop: signing in cannot fix the Worker's own key) or to the asleep state",
      "the refusal is rendered as not-found or an empty column",
      "a mocked or stubbed 403 stands in for the real Access front"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "zone_refusing_worker",
      "action": {
       "actor": "api_client",
       "steps": [
        "prove the zone's `403 text/html` on /health with curl",
        "GET /library/00000000-0000-4000-8000-b00000000012 with the lane cookie jar on the re-booted worker"
       ]
      },
      "end_state": {
       "must_observe": [
        "the banner `your holocron is asking you to sign in again`",
        "status neither `301`, `302`, `303`, `307` nor `308` and no Location header",
        "`0` `[data-testid=\"device-retry\"]` controls"
       ],
       "must_not_observe": [
        "a redirect to /sign-in",
        "`your holocron is asleep`",
        "`Edge Inference Cost Curves` (no document text may render)"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-5",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN lane_private_stack is up WHEN /library/00000000-0000-4000-8000-b0000000000c is requested with no cookie plus `x-holocron-inner-render: 1`, and with a forged session cookie THEN each answers 307 to /sign-in with no document or not-found text and 0 device requests",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs",
   "test_function": "LIB11-003 AC-5 no valid session is sent to sign-in before any device request",
   "verify": "bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t \"LIB11-003 AC-5\"",
   "test_tier": "integration",
   "verification_service": "lane-owned private stack: PG18 + real seed CLI, real origin + wire capture, lane workerd, real /api/auth, real chromium, real Access front",
   "unit_test_justified": null,
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "lane-owned private stack: PG18 + real seed CLI, real origin + wire capture, lane workerd, real /api/auth, real chromium, real Access front",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the page trusts the proxy's cookie-presence gate, so a request carrying `x-holocron-inner-render: 1` renders (today: 200 with the stub)",
      "the page probes the device before resolving the session, so an anonymous request costs a /health or /mcp hop",
      "an invalid session renders the not-found copy, telling a real id from a missing one"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "lane_private_stack",
      "action": {
       "actor": "api_client",
       "steps": [
        "GET /library/00000000-0000-4000-8000-b0000000000c with no cookie and header `x-holocron-inner-render: 1`"
       ]
      },
      "end_state": {
       "must_observe": [
        "status `307` with Location `/sign-in`",
        "`0` requests to /mcp and `0` to /health on the wire"
       ],
       "must_not_observe": [
        "an empty 200 page (status 200)",
        "`No document with that id` or `Edge Inference Cost Curves` in the body",
        "a non-zero device request count"
       ]
      }
     },
     {
      "start_ref": "lane_private_stack",
      "action": {
       "actor": "api_client",
       "steps": [
        "GET /library/00000000-0000-4000-8000-b0000000000c with `Cookie: better-auth.session_token=forged.not-a-session`"
       ]
      },
      "end_state": {
       "must_observe": [
        "status `307` with Location `/sign-in`",
        "`0` requests to /mcp and `0` to /health on the wire"
       ],
       "must_not_observe": [
        "`Seeded evaluation chart` in the body",
        "an empty 200 page with no redirect",
        "a non-zero device request count"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "Every operator page response the lane receives carries a Cache-Control header containing `private` and `no-store`, and none carries x-holocron-cache.",
   "verify": "bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t \"LIB11-003 AC-1\"",
   "maps_to_ac": "AC-1",
   "test_type": "integration"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "A malformed id adds 0 requests to /mcp and 0 to /health (refused before any device request); an absent uuid adds at least 1 /mcp request.",
   "verify": "bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t \"LIB11-003 AC-2\"",
   "maps_to_ac": "AC-2",
   "test_type": "integration"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "Retry is clicked exactly once and the URL is unchanged after the document returns.",
   "verify": "bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t \"LIB11-003 AC-3\"",
   "maps_to_ac": "AC-3",
   "test_type": "integration"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The refusal leg re-proves `403 text/html` from the real zone in the same run and fails, never skips, on any other answer.",
   "verify": "bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t \"LIB11-003 AC-4\"",
   "maps_to_ac": "AC-4",
   "test_type": "integration"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "Both no-session requests add 0 requests to /mcp and 0 to /health on the lane's wire capture.",
   "verify": "bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs -t \"LIB11-003 AC-5\"",
   "maps_to_ac": "AC-5",
   "test_type": "integration"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "LIB11-003",
  "commit_sha": "199fe5ad31e5be14c3053555692c758bcae5966a",
  "done": "/library/[documentId] now reads the real device in the contract's order — headers() outside any try, session via createContext first (null redirects to /sign-in before any device request), a z.string().uuid() gate that 404s malformed ids with zero device hops, device.status probed before documents.byId (unreachable → asleep with onRetry=retryDocument.bind, auth_failed → unauthorized, never a /sign-in loop), byId's bare-null → notFound() at HTTP 404 with the new shell-wrapped not-found.tsx, and the document mount rendering through DocumentScreen with assetBase /library/<id>/assets (packages/web/app/(app)/library/[documentId]/page.tsx:49) — with the band derived by the one shared cascade in packages/web/lib/document-body/provenance.ts that /d/[token] also reads (output byte-identical), toggleDocumentShare deleted and retryDocument (revalidatePath-only) added in actions.ts:6, the operator cache pair stamped at the proxy pass-through (packages/web/proxy.ts:262) plus the contract's four sources recorded in packages/web/next.config.ts:28, and the new lane packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs green 5 pass / 0 fail (85 expect calls) with per-AC -t verifies all exit 0.",
  "deviations": [
    "The task's RED expectation says AC-1..AC-4 fail on `This document could not be found.`, but the wave-C base stub actually renders DESIGN11-001's recomposed `No document with that id` at HTTP 200, so RED was proven on the status/state/copy assertions that did change (captured in .tmp/LIB11-003/cycle-1/red/).",
    "AC-2's must_observe `href=\"/chats\"` is replaced by the shell's stable testids (operator-identity, operator-sign-out) because AppShell navigates via router.push and renders no anchor hrefs (packages/web/components/organisms/AppShell.tsx:48).",
    "AC-4's zone probe asserts TC-4's pinned `403 text/html` without the fixture's 'plus a charset' because the live zone answers the bare content-type (recorded in .tmp/LIB11-003/cycle-3/green/ac4-zone-health.json).",
    "AC-1's h2 count reads `<h2 class=\"group` (the typeset headings' shared prefix) instead of every `<h2>` because the operator chrome renders a visually-hidden Base UI dialog-title <h2> of its own."
  ],
  "concerns": [
    "The next.config.ts entries (packages/web/next.config.ts:36) are inert on vinext 1.0.0-beta.8 — the real stamp is the proxy pass-through — so a future vinext upgrade that changes the merge or finalizer semantics should be checked against AC-1's header assertions before it is trusted.",
    "The proxy stamp now reaches every /library/:path* and /chats/:path* response including Server Action posts and the inner-render path; AC-5's 307s were re-verified green, but any future surface that needs a different Cache-Control under those matchers will have to negotiate with this header.",
    "The lane's initdb recovery sweep runs ipcrm against machine-wide segments during boot; its safety rests entirely on the dead-creator/dead-last-operator rule (packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs:541), so two lanes booting in the same instant share a theoretical race window on macOS."
  ],
  "findings": [
    "vinext 1.0.0-beta.8 cannot apply next.config headers() Cache-Control over a dynamic page: applyConfigHeadersToResponse sets a config value only when overwriteExisting contains the name or the response has none, and the page finalization call (node_modules/vinext/dist/server/app-rsc-handler.js:849) passes no overwriteExisting — only the static-metadata route path does.",
    "Middleware response headers merge with set() semantics — 'middleware owns singular response headers like Cache-Control' (node_modules/vinext/dist/server/middleware-response-headers.js:38) — which makes the proxy pass-through the working stamping site; the /d/:token pair worked only because proxy.ts re-asserts it, never because of next.config.",
    "vinext stamps dynamic pages `no-store, must-revalidate` with no private directive, so the routing contract's private,no-store rows were unimplemented for every operator page until this task's proxy stamp.",
    "macOS lane hygiene: kern.sysv.shmmni is 32, an immediate SIGKILL after SIGTERM leaks one shm segment per postgres boot, macOS ipcs prints no nattch so the safe sweep test is `ipcs -m -p` CPID/LPID liveness via `ps -o stat=` (zombies count as dead), and USER is not always exported — resolve the owner with `id -un`; 26 leaked segments were found and repaired on this machine.",
    "The private stack boots fast in practice — PG+seed+origin+wrangler in roughly 10-30 seconds and a vinext build around 25-30 seconds on this machine.",
    "The seed self-reports conversations: 5 (the AC-2 conversation-id case works as written), and dist/client/_headers is generated by vinext for static assets only — config headers never reach page HTML from that file."
  ],
  "scope_impact": [
    {
      "target": "GATE:sprint-11 step 51",
      "found": "bun test packages/web/e2e/sprint-08/design08-001-render-contract.test.mjs fails 5/14 at this task's base and head alike (verified by stash run) because it requires a storybook-static/index.json capture and built bundles that task worktrees do not have.",
      "change": "Gate step 51 needs a stated prerequisite (a storybook build step or a committed fixture) or an environment-conditional scope, since the failures are environmental, not code regressions."
    },
    {
      "target": "ROADMAP",
      "found": "The routing contract's `private, no-store` rows for `/` and `/sign-in` remain unstamped — both were deliberately kept outside this task's grant, and /sign-in is also deliberately absent from the proxy matcher.",
      "change": "A future task (or a contract edit) should either extend the proxy stamp to those two rows or amend the routing contract's cache-posture table to match the shipped state."
    },
    {
      "target": "LIB11-004, LIB11-005",
      "found": "The two UC-LIB-03 flow specs these tasks own (packages/web/e2e/sprint-11/reading-column-parity.spec.ts and citations-and-anchors.spec.ts) do not exist yet, and their held-stack runs will now observe the operator pages carrying Cache-Control: private, no-store from the proxy stamp.",
      "change": "Author the flow specs against the stamped headers as the new normal, and note that gate step 45's mechanical `href=\"/chats\"` phrasing (inherited into any spec copied from the task text) cannot hold — use the shell testids."
    }
  ],
  "feedback": [
    "Write cache-posture ACs against a verified stamping site: the task assumed next.config headers() could pin private,no-store and needed two amendment cycles plus a live proof to land one line in proxy.ts.",
    "Mechanical in-shell assertions should name stable testids, not markup guesses — the `href=\"/chats\"` must_observe could never have passed against the shipped AppShell.",
    "State RED expectations against the actual wave-C base: the stub's rendered copy was already DESIGN11-001's, so the named `This document could not be found.` failure signature never existed.",
    "Fixture prose that pins wire literals should be re-verified at plan time — the zone's `plus a charset` did not match the live Cloudflare answer, and TC-4's own wording was the accurate one.",
    "The SHMMNI remedy belongs in the fixture as a recipe (ipcs -m -p, dead CPID/LPID rule, id -un, ipcrm -m), not a hint."
  ]
}
```
