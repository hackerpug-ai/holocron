# BFF14-002 — The one share hook holds the settled bound, announces it, and announces a refusal; nothing else writes useShareMutation.ts

> Sprint: [`sprint-14-revocation-is-one-click-and-a-stated-bound`](./SPRINT.md) · Sequence: 14 · Wave: B
> AGENT: planner=trpc-planner | implementer=trpc-implementer | reviewer=trpc-reviewer
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0
> Status: Backlog
> PROPOSED-BY: trpc-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=trpc-planner | implementer=trpc-implementer | reviewer=trpc-reviewer

Proposed By: trpc-planner

## BACKGROUND

**Problem.** A settled row unshare states nothing. documents.unshare answers `revocationSlaSeconds: 60`, but useShareMutation.ts's unshare onSuccess (61-73) reads only `data.documentId`, and the only toast on /library is `Link copied` (LibraryScreen.tsx:103). A refused unshare is silent: the mutation has no onError.

**Why it matters.** UC-SHARE-03 AC-2 requires the bound stated at the moment of unsharing, and the holdout `revoking-while-the-device-is-unreachable-does-not-pretend-to-succeed` requires a named failure with no bound. In the Shared view (`/library?share=shared`) the unshared row leaves the list on refetch, so only an announcement can carry the statement there (ruling A).

**Current.** At HEAD d12eeddb9 no client code reads `revocationSlaSeconds` and no `[data-share-affordance="revocation-bound"]` exists. The BFF already classifies an unreachable device (mcp.ts:160-198), and the row correctly does not flip on a refusal (useShareMutation.ts:16-29).

**Desired.** Ruling C: this task is the only writer of the hook. It adds `bounds` for LIB14-001, calls DESIGN14-001's `announceUnshared(documentId, seconds)` on a settled unshare and `announceUnshareRefused(documentId)` on a refused one, and leaves the share path and the invalidations byte-unchanged.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: in the unshare mutation add `bounds` state set in onSuccess in the same handler as setLinks, call `announceUnshared(data.documentId, data.revocationSlaSeconds)` before returning the unchanged invalidation Promise.all, add `onError: (_error, variables) => announceUnshareRefused(variables.id)`, and return `bounds` from the hook.
- NEVER: call toast.add, write copy, pass error.message or an error code, invalidate, or touch links/bounds in onError; never add onMutate, onSettled or an optimistic write; never change the share mutation.
- NEVER: edit RevocationStatement.tsx, LibraryRow.tsx, LibraryData.tsx, LibraryScreen.tsx, revocation-world.ts, playwright.config.ts or any server/** or platform/** file.
- STRICTLY: the spec makes the device unreachable only by SIGTERM of the pid in E2E_ORIGIN_PID_FILE and respawns it DETACHED with the same command. It uses no page.route, context.route, addInitScript, addCookies or test.skip, reads psql SELECT-only, calls ensureDoc200Private(page) first and in afterAll, and runs serially with every other document-200 lane.
- STRICTLY: the file stays free of the token `documents.search` (BFF13-002's grep gate).

## SPECIFICATION

**Objective:** Make the one share hook state the device-confirmed revocation bound at the moment an unshare settles, name a refused unshare in fixed words with no bound, and hold the settled bound for the row, all through DESIGN14-001's helpers.

**Success state:** Gate step 31 prints `2 passed`. On `/library?share=shared`, with the origin stopped, one Unshare press leaves exactly one toast `The link may still work` / `Your holocron didn't confirm the unshare. Try again — repeating it is safe.`, no bound, the row `Public`, psql `t`, 0 documents.list operations and the link still `200`. After a detached respawn, one press turns that same toast into `Unshared` with `data-bound-seconds="60"` and `The public link stops working within 60 seconds. Sharing again later makes a new link; this one stays withdrawn.`, no frame before responseEnd, the row gone from the Shared list, and psql `f|NULL`. Gate step 32's four lines match exactly.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **r5_gate_world_external_origin** (cli): The R5 search world from gate steps 1-29, kept and re-held in external-origin mode by gate step 30: the real origin started by hand on 127.0.0.1:14112 with its pid in /tmp/s14-origin.pid, the built Worker on 127.0.0.1:8788, database holocron_test_s14_gate on the private cluster 127.0.0.1:55414
  - `HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key PORT=14112 nohup bun packages/platform/src/index.ts >/tmp/s14-origin.log 2>&1 & echo $! >/tmp/s14-origin.pid` then `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:14112/health` prints `200`
  - `E2E_ORIGIN_MODE=external E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-seed --no-playwright --hold` prints `e2e-web: origin preflight passed` and a line starting `e2e-web: holding`, with no `seed gate passed` line
  - `psql -Atc "select count(*), count(*) filter (where is_public) from documents"` prints exactly `200|26`
  - `psql -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"` prints `f|NULL` (E2E14-001's ensureDoc200Private heals a `t|<token>` left by a crashed run)
- **operator_session_real_form** (ui_flow): The operator signed in through the REAL /sign-in form by E2E14-001's re-exported signIn(page); the session cookie is minted by BetterAuth into real D1
  - signIn(page) drives `[data-testid="sign-in-form"]` with `operator@holocron.local` / `holocron-e2e-operator` and lands on `/chats`
  - the browser context is created with an empty storage state; no cookie is added by the spec
- **doc200_shared_warm_in_shared_view** (ui_flow): Document 200 shared through its own row's `···` menu on unfiltered /library (never a database write), its public link warmed at the edge, and the page then on the Shared view
  - on `/library`, `[data-testid="library-row"][data-document-id="00000000-0000-4000-8000-b000000000c8"]` → `···` → `Share` produces one `documents.share` answer; `psql -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"` prints `t|mcp-` followed by a uuid (token T)
  - E2E14-001's `probePublic(T)` twice: the second answer reads status `200` and `x-holocron-cache: HIT`
  - `page.goto('/library?share=shared')` lists `[data-testid="library-row"][data-document-id="00000000-0000-4000-8000-b000000000c8"]` whose `[data-share-affordance="pip"]` aria-label reads `Shared`
- **refusal_on_screen** (ui_flow): The state AC-2's test leaves on the shared page: the refused unshare's toast on screen, document 200 still public and listed, the origin stopped. When the AC-1/AC-4 test runs alone it arranges this first through the same helper (share via the row, warm, stop, press Unshare)
  - exactly one `[data-slot="toast"][data-type="error"]` titled `The link may still work` on `/library?share=shared`
  - `psql -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"` prints `t|` followed by T
  - `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:14112/health` prints `000` (the origin process is stopped)

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — once the device answers, one press states the answer's 60 at that moment, replacing the refusal in place, and the statement outlives the row in the Shared view

**GIVEN** the refusal toast `The link may still work` on the same page (`/library?share=shared`, no reload), document 200 still `t|<T>` and listed, and the origin stopped  
**WHEN** the origin is respawned DETACHED with the gate's boot command (pidfile rewritten, /health `200`) and `Unshare` is pressed once on document 200's row in the Shared view  
**THEN** exactly one documents.unshare operation goes out and its answer carries `revocationSlaSeconds` `60`; zero sampled frames show `[data-share-affordance="revocation-bound"][data-document-id="00000000-0000-4000-8000-b000000000c8"]` before that request's responseEnd and the ANNOUNCEMENT hook is present within `1000` ms after it; the page still holds exactly ONE `[data-slot="toast"]`, now `data-type="success"` with title `Unshared`, whose announcement hook reads `data-bound-seconds="60"` and exactly `The public link stops working within 60 seconds. Sharing again later makes a new link; this one stays withdrawn.`; after the list refetch document 200 has `0` rows in the Shared view while the announcement is still attached; no reload happened; psql reads `f|NULL`

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts` |
| Test function | `BFF14-002 AC-1` |
| Tier | `e2e` |
| Verification service | real chromium (1440x1000) on the held built Worker 127.0.0.1:8788 over the real origin process on 127.0.0.1:14112 started by hand with its pid in /tmp/s14-origin.pid (external-origin mode), the real /api/trpc ndjson stream watched with page.on('request') / page.on('response') and Resource Timing, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep "BFF14-002 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium (1440x1000) on the held built Worker 127.0.0.1:8788 over the real origin process on 127.0.0.1:14112 started by hand with its pid in /tmp/s14-origin.pid (external-origin mode), the real /api/trpc ndjson stream watched with page.on('request') / page.on('response') and Resource Timing, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate
- **negative control** — would fail if:
  - the hook never calls announceUnshared (today's code): the row leaves the Shared list with nothing stated, so 0 announcement hooks exist
  - the statement is optimistic (fired in onMutate or before the answer): a hook frame appears before the documents.unshare responseEnd
  - the announcement is added under a fresh id instead of `unshare-<documentId>`: 2 toasts, the red refusal left beside the success
  - announceUnshared receives an empty or static value instead of the answer's number: `data-bound-seconds` is not `60`
  - the unshare invalidation is removed (a no-op onSuccess): the row stays in the Shared list
- **evidence**: event_log (capture required: True)
- **case 1** — start `refusal_on_screen` · actor: user (the signed-in operator in real chromium)
  - step: respawn the origin with `spawn('bun', ['packages/platform/src/index.ts'], {detached: true})` (PORT=14112, HOLO_KEY_WEB, HOLO_KEY_MCP, and the inherited DATABASE_URL / HOLO_DANGEROUS_ALLOW_PROD_DB / FLEET_URL), `child.unref()`, write the new pid to /tmp/s14-origin.pid, and wait for GET `/health` `200`
  - step: call E2E14-001's `probePublic(T)` and record its status
  - step: arm a requestAnimationFrame sampler (page.evaluate) recording performance.now() and the count of `[data-share-affordance="revocation-bound"][data-document-id="00000000-0000-4000-8000-b000000000c8"]` each frame, a window sentinel, and a page.on('request') counter of documents.unshare and documents.list operations (batch path split on `,`)
  - step: without reloading, open `[data-testid="library-row"][data-document-id="00000000-0000-4000-8000-b000000000c8"]` → `···` → `Unshare` once
  - step: read `revocationSlaSeconds` from the documents.unshare ndjson chunk and that request's Resource Timing `responseStart` / `responseEnd`
  - step: wait 3000 ms, then read the toasts, the announcement hook, document 200's row count on `/library?share=shared`, the sentinel and `psql -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"`
  - must_observe: exactly `1` documents.unshare operation, whose answer carries `revocationSlaSeconds` `60`
  - must_observe: `0` sampled frames with the revocation-bound hook before responseEnd, and the hook present within `1000` ms after it
  - must_observe: exactly `1` `[data-slot="toast"]`, now `data-type="success"` with `[data-slot="toast-title"]` `Unshared`
  - must_observe: its `[data-share-affordance="revocation-bound"][data-variant="announcement"]` has `data-bound-seconds="60"` and text exactly `The public link stops working within 60 seconds. Sharing again later makes a new link; this one stays withdrawn.`
  - must_observe: document 200 has `0` rows on `/library?share=shared` after the refetch while that announcement is still attached
  - must_observe: the window sentinel survives (`reloads: 0`) and psql prints `f|NULL`
  - must_not_observe: the error toast `The link may still work` still attached beside the success (2 toasts)
  - must_not_observe: a revocation-bound hook in any frame before responseEnd
  - must_not_observe: no announcement at all (0 hooks) after the row leaves the Shared list
  - must_not_observe: a `data-bound-seconds` other than `60`
  - must_not_observe: psql still reading `t` after the answer

</details>

### AC-2 — a refused unshare says the link may still work, in fixed words, and states no bound

**GIVEN** document 200 shared through its row menu (token T), its public link warm (`HIT`), and the signed-in page on `/library?share=shared` listing its row as `Shared`  
**WHEN** the real origin is SIGTERMed through E2E_ORIGIN_PID_FILE (port 14112 then refuses) and the row's `···` → `Unshare` is pressed once  
**THEN** the documents.unshare ndjson chunk carries an error whose `data.code` is `SERVICE_UNAVAILABLE`; exactly one `[data-slot="toast"]` renders with `data-type="error"`, title exactly `The link may still work` and description exactly `Your holocron didn't confirm the unshare. Try again — repeating it is safe.`; it is still attached `12` s later; there is no `[data-share-affordance="revocation-bound"][data-document-id="00000000-0000-4000-8000-b000000000c8"]` and no toast text matching `/\d+\s*seconds/`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts` |
| Test function | `BFF14-002 AC-2` |
| Tier | `e2e` |
| Verification service | real chromium (1440x1000) on the held built Worker 127.0.0.1:8788 over the real origin process on 127.0.0.1:14112 started by hand with its pid in /tmp/s14-origin.pid (external-origin mode), the real /api/trpc ndjson stream watched with page.on('request') / page.on('response') and Resource Timing, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep "BFF14-002 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium (1440x1000) on the held built Worker 127.0.0.1:8788 over the real origin process on 127.0.0.1:14112 started by hand with its pid in /tmp/s14-origin.pid (external-origin mode), the real /api/trpc ndjson stream watched with page.on('request') / page.on('response') and Resource Timing, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate
- **negative control** — would fail if:
  - onError is absent (today's hook): the press is silent and 0 toasts render
  - onError interpolates error.message: the description reads `The device is not answering…` instead of the fixed sentence
  - the refusal states a bound (a copy of the success path): a revocation-bound hook or `60 seconds` appears
  - the refusal toast is timed like the success: it is gone before 12 s
- **evidence**: event_log (capture required: True)
- **case 1** — start `doc200_shared_warm_in_shared_view` · actor: user (the signed-in operator in real chromium)
  - step: read the pid from E2E_ORIGIN_PID_FILE, confirm it is alive, send SIGTERM, and poll until 127.0.0.1:14112 refuses (fail closed with a named remedy if the kill cannot be confirmed)
  - step: arm a page.on('response') reader for the documents.unshare batch and a page.on('request') counter of documents.list operations
  - step: open `[data-testid="library-row"][data-document-id="00000000-0000-4000-8000-b000000000c8"]` → `···` → `Unshare` once and wait for the documents.unshare response
  - step: read the ndjson chunk's `error.data.code`, count `[data-slot="toast"]`, and read its `data-type`, `[data-slot="toast-title"]` and `[data-slot="toast-description"]`
  - step: count `[data-share-affordance="revocation-bound"][data-document-id="00000000-0000-4000-8000-b000000000c8"]` and the toast texts matching `/\d+\s*seconds/`; wait 12 s with the pointer parked outside the toast viewport and count the toast again
  - must_observe: the documents.unshare ndjson chunk carries `error.data.code` `SERVICE_UNAVAILABLE`
  - must_observe: exactly `1` `[data-slot="toast"]` with `data-type="error"`
  - must_observe: its title is exactly `The link may still work` and its description is exactly `Your holocron didn't confirm the unshare. Try again — repeating it is safe.`
  - must_observe: the same toast is still attached `12` s later
  - must_not_observe: `0` toasts after the refused press (a silent failure)
  - must_not_observe: a `[data-share-affordance="revocation-bound"]` for document 200
  - must_not_observe: any toast text matching `/\d+\s*seconds/`
  - must_not_observe: `The device is not answering` in the toast (the device message instead of the fixed copy)

</details>

### AC-3 — the refusal changes nothing: the row, Postgres, the public link and the list cache stay as the server last said

**GIVEN** the same refused unshare as AC-2 (document 200 shared as token T, link warm, origin stopped)  
**WHEN** the refused documents.unshare response has arrived  
**THEN** the row's pip still reads `Shared` with the word `Public`; `0` documents.list operations follow in the next 3000 ms; psql reads `t` with the same token T; E2E14-001's probePublic(T) answers `200` (the warm edge copy, so the link still resolves)

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts` |
| Test function | `BFF14-002 AC-3` |
| Tier | `e2e` |
| Verification service | real chromium (1440x1000) on the held built Worker 127.0.0.1:8788 over the real origin process on 127.0.0.1:14112 started by hand with its pid in /tmp/s14-origin.pid (external-origin mode), the real /api/trpc ndjson stream watched with page.on('request') / page.on('response') and Resource Timing, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep "BFF14-002 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium (1440x1000) on the held built Worker 127.0.0.1:8788 over the real origin process on 127.0.0.1:14112 started by hand with its pid in /tmp/s14-origin.pid (external-origin mode), the real /api/trpc ndjson stream watched with page.on('request') / page.on('response') and Resource Timing, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate
- **negative control** — would fail if:
  - onError invalidates (an onSettled variant): documents.list operations follow the refusal and the list drops to the asleep state
  - an optimistic flip: the pip reads `Unshared` although psql reads `t`
  - the client writes despite the error (a stub that nulls locally): psql reads `f|NULL` or the row loses its address
- **evidence**: db_query (capture required: True)
- **case 1** — start `doc200_shared_warm_in_shared_view` · actor: user (the signed-in operator in real chromium)
  - step: after the refused documents.unshare response, count documents.list operations for 3000 ms
  - step: read `[data-testid="library-row"][data-document-id="00000000-0000-4000-8000-b000000000c8"]`'s `[data-share-affordance="pip"]` aria-label and the row word
  - step: read `psql -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"`
  - step: call E2E14-001's `probePublic(T)` and record status and `x-holocron-cache`
  - must_observe: `0` documents.list operations in the 3000 ms after the refused response, with the row still listed
  - must_observe: the pip aria-label reads `Shared` and the row word reads `Public`
  - must_observe: psql prints `t|` followed by the same token T
  - must_observe: `/d/T` answers `200` with `x-holocron-cache: HIT`
  - must_not_observe: the pip reading `Unshared` after the refusal
  - must_not_observe: psql reading `f|NULL` after the refusal
  - must_not_observe: `/d/T` answering `404` while the operator was told the link may still work
  - must_not_observe: the `your holocron is asleep` banner replacing the rows (an empty list)

</details>

### AC-4 — the replaced announcement is a normal, transient dialog, not a hidden alert, and the timing is on record

**GIVEN** the success from AC-1, which replaced the refusal under the same id `unshare-<documentId>`  
**WHEN** the lane reads the success toast root's attributes, parks the pointer outside the toast viewport with the page in front, and watches the toast for 12 s  
**THEN** the success toast root has role `dialog` and no `aria-hidden="true"`, it is detached within `12` s of turning into `Unshared` (its 10 s timeout, not the refusal's 0), `/d/T` answered `200` after the respawn and before the retry, and record 4 carries numeric `response_start_ms`, `response_end_ms` and `statement_first_frame_ms`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts` |
| Test function | `BFF14-002 AC-4` |
| Tier | `e2e` |
| Verification service | real chromium (1440x1000) on the held built Worker 127.0.0.1:8788 over the real origin process on 127.0.0.1:14112 started by hand with its pid in /tmp/s14-origin.pid (external-origin mode), the real /api/trpc ndjson stream watched with page.on('request') / page.on('response') and Resource Timing, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep "BFF14-002 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium (1440x1000) on the held built Worker 127.0.0.1:8788 over the real origin process on 127.0.0.1:14112 started by hand with its pid in /tmp/s14-origin.pid (external-origin mode), the real /api/trpc ndjson stream watched with page.on('request') / page.on('response') and Resource Timing, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate
- **negative control** — would fail if:
  - announceUnshared omits `priority`, so the refusal's `priority:'high'` survives Base UI's same-id merge: the success renders as `role="alertdialog"` with `aria-hidden="true"`, hidden from assistive tech
  - the success keeps the refusal's `timeout: 0` (a merge without a timeout): it is still attached 12 s later
  - the respawned origin is not serving (a no-op respawn): `/d/T` or the retry fails
- **evidence**: event_log (capture required: True)
- **case 1** — start `refusal_on_screen` · actor: user (the signed-in operator in real chromium)
  - step: after AC-1's retry, read the success toast root's `role` and `aria-hidden`
  - step: call `page.bringToFront()`, move the pointer to (0, 0), and poll `[data-slot="toast"]` for 12 s
  - step: append record 4 to the evidence file: the refusal's 12 s persistence, the post-respawn probePublic status, role, aria-hidden, the detach time, and the three timestamps
  - must_observe: the success toast root has role `dialog`
  - must_observe: `aria-hidden` is absent (null) on the success toast root
  - must_observe: the success toast is detached within `12` s after it turned into `Unshared`
  - must_observe: `/d/T` answered `200` after the respawn and before the retry
  - must_observe: record 4 carries numeric `response_start_ms`, `response_end_ms` and `statement_first_frame_ms`
  - must_not_observe: role `alertdialog` on the success toast
  - must_not_observe: `aria-hidden="true"` on the success toast
  - must_not_observe: the success toast still attached after 12 s (timeout 0 survived)
  - must_not_observe: an empty record 4 (no timestamps)

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The announcement's `data-bound-seconds` equals the documents.unshare answer's revocationSlaSeconds when the retry succeeds. | AC-1 | happy_path | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep "BFF14-002 AC-1"` |
| TC-2 | The count of sampled frames showing the revocation-bound hook before the documents.unshare responseEnd equals 0. | AC-1 | happy_path | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep "BFF14-002 AC-1"` |
| TC-3 | The count of `[data-slot="toast"]` elements equals 1 after the success replaces the refusal. | AC-1 | happy_path | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep "BFF14-002 AC-1"` |
| TC-4 | The error toast title equals `The link may still work` after a refused documents.unshare. | AC-2 | error | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep "BFF14-002 AC-2"` |
| TC-5 | The count of revocation-bound hooks for document 200 equals 0 after a refused documents.unshare. | AC-2 | error | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep "BFF14-002 AC-2"` |
| TC-6 | The count of documents.list operations equals 0 in the 3000 ms after a refused documents.unshare. | AC-3 | edge_case | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep "BFF14-002 AC-3"` |
| TC-7 | psql reads `t` for document 200 after a refused documents.unshare. | AC-3 | edge_case | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep "BFF14-002 AC-3"` |
| TC-8 | The success toast's `role` attribute equals `dialog` after it replaces a refusal under the same id. | AC-4 | edge_case | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep "BFF14-002 AC-4"` |

## READING LIST (canonical pattern first)

- packages/web/components/library/useShareMutation.ts :31-86 — the hook this task is the only writer of: links, the two mutations, the BFF13-002 invalidations
- packages/web/components/molecules/RevocationStatement.tsx — DESIGN14-001's announceUnshared / announceUnshareRefused and the revocation-bound hook (lands in wave A)
- node_modules/@base-ui/react/toast/store.js :118-200 — addToast with an existing id calls updateToastInternal({...prevToast, ...updates}): priority survives unless passed
- node_modules/@base-ui/react/toast/root/ToastRoot.js :418-425 — priority 'high' renders role alertdialog and aria-hidden while unfocused
- packages/web/server/device/mcp.ts :143-198, 561-600 — the classified device failures the refusal chunk carries
- packages/web/lib/trpc/client.ts — httpBatchStreamLink: a refused mutation arrives as an error inside an HTTP-200 ndjson chunk
- packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts :176-260 — canonical pattern: pidfile read, SIGTERM, port-quiet wait, detached respawn and pidfile rewrite
- packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts — operation counter over batch paths and the frame sampler against Resource Timing
- packages/web/e2e/sprint-14/revocation-world.ts — E2E14-001's signIn, probePublic, doc200State, ensureDoc200Private, appendRecord and evidencePath
- .tmp/kb-sprint-tasks-plan/sprint-14-revocation-is-one-click-and-a-stated-bound/SPRINT.candidate.md — gate steps 30-33 (external origin, this lane, its four evidence lines, the eye step)

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/components/library/useShareMutation.ts (MODIFY)
- packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts (NEW)
- .tmp/sprint-14-revocation-is-one-click-and-a-stated-bound/e2e-evidence/bff14-002-refused-unshare.json (NEW)

**Write scope** (what each allowed write may change)

- packages/web/components/library/useShareMutation.ts: `bounds` state + unshare onSuccess announce + unshare onError announce; the share path, the links map and the invalidations stay byte-unchanged
- packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts: the one refusal lane, replacing LIB14-002's lib14-002-refused-unshare.spec.ts (which never existed)
- .tmp/sprint-14-revocation-is-one-click-and-a-stated-bound/e2e-evidence/bff14-002-refused-unshare.json: the lane's evidence records 1-4

**WRITE-PROHIBITED**

- packages/web/components/molecules/** — RevocationStatement.tsx is DESIGN14-001's; ShareControl.tsx is untouched
- packages/web/components/organisms/** — LibraryRow.tsx is DESIGN14-001's
- packages/web/components/library/LibraryData.tsx and packages/web/components/screens/LibraryScreen.tsx — LIB14-001's
- packages/web/components/library/DocumentShareBar.tsx — BFF14-001's
- packages/web/server/**, packages/web/lib/**, packages/web/proxy.ts — no BFF or header change here
- packages/platform/** — no device release
- packages/web/playwright.config.ts and packages/web/e2e/sprint-14/revocation-world.ts — E2E14-001's
- packages/web/e2e/sprint-14/* other than this task's spec — other tasks' lanes
- packages/web/e2e/sprint-08/**, packages/web/e2e/sprint-13/** — re-run unmodified
- .spec/e2e-policy/**

## CAPABILITY CHAIN

- **touches**: CAP-BFF-04
- **provide**: useShareMutation().bounds: Record<documentId, revocationSlaSeconds> set only by a settled documents.unshare, consumed by LIB14-001
- **provide**: announceUnshared(documentId, revocationSlaSeconds) called only from the settled unshare (toast id unshare-<documentId>)
- **provide**: announceUnshareRefused(documentId) called only from a refused unshare (same id; no bound, no invalidation, row unchanged)
- **consume**: documents.unshare answer {documentId, isPublic:false, revocationSlaSeconds} (documents.ts:143-155)
- **consume**: DESIGN14-001's packages/web/components/molecules/RevocationStatement.tsx: announceUnshared / announceUnshareRefused and the revocation-bound DOM hook
- **consume**: E2E14-001: E2E_REVOCATION_GATED and the revocation-world helpers, including the self-healing document-200 arrange
- **consume**: an external-origin held stack whose origin pid is in /tmp/s14-origin.pid (gate step 30)
- **boundary_contract**: the statement fires only in the unshare onSuccess, after the device answered: never optimistic, never on a refusal
- **boundary_contract**: the stated number is only the answer's revocationSlaSeconds, never a client constant
- **boundary_contract**: onError states no bound, never touches links or bounds, and invalidates nothing (BFF13-002's onSuccess-only contract)
- **boundary_contract**: one toast id per document (`unshare-<documentId>`), so a successful retry replaces a refusal in place and a repeat never stacks
- **boundary_contract**: words, toast options and the DOM hook come only from RevocationStatement.tsx; the hook holds wiring and state

## DESIGN / CODE PATTERN

**References**

- .spec/prds/web-client/07-uc-share.md (UC-SHARE-03 AC-1, AC-2)
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md (:158 bound in text beside the pip, :220 toast carries the revoke statement)
- .spec/prds/web-client/10-technical-requirements/09-capability-chains.md (CAP-BFF-04)
- .spec/scenarios/UC-SHARE-03/revoking-while-the-device-is-unreachable-does-not-pretend-to-succeed.scenario.md
- .tmp/kb-sprint-tasks-plan/sprint-14-revocation-is-one-click-and-a-stated-bound/FUSION-R2.md (rulings A, B, C, D, G)

**Interaction notes**

- SPEC SHAPE (gate step 31): both tests run on `/library?share=shared` on ONE page created in beforeAll (`test.describe.configure({ mode: 'serial' })`, `browser.newContext({ viewport: { width: 1440, height: 1000 } })`). Test 1 is titled `BFF14-002 AC-2 · BFF14-002 AC-3 — …` (refusal) and test 2 `BFF14-002 AC-1 · BFF14-002 AC-4 — …` (retry). Each AC's `--grep` selects exactly one test, and step 31's `--grep "BFF14-002"` selects both (`2 passed`).
- TEST 2 ALONE: if the shared page holds no refusal toast for document 200 (test 1 did not run in this invocation), test 2 first arranges it through the same helper (share via the row on /library, probePublic twice, SIGTERM, press Unshare, wait for the error toast). Records 1-2 are written only by test 1.
- EVIDENCE: beforeAll truncates the evidence file (appendRecord appends). Records 1-3 are exactly gate step 32's lines. Record 4 (not read by step 32's `sed -n '1,3p'`) carries `refusal_toast_present_after_12s`, `public_link_status_after_respawn`, `success_toast_role`, `success_toast_aria_hidden`, `success_toast_gone_within_12s`, `response_start_ms`, `response_end_ms`, `statement_first_frame_ms` and `announcement_text` (the round-2 timing finding: onSuccess can see the chunk before the stream closes, so both timestamps are on record).
- REFUSAL READ: httpBatchStreamLink answers HTTP 200 and carries the error inside the ndjson chunk (BFF13-002's finding). Read `error.data.code` from the chunk, never the HTTP status.
- RESPAWN: detached (`detached: true`, `child.unref()`, stdio to /tmp/s14-origin.log) so the origin outlives Playwright for gate steps 32-33. afterAll respawns it the same way if it is dead, then calls ensureDoc200Private(page).
- TIMERS: Base UI pauses toast timers while the viewport is hovered or the window is out of focus, so park the pointer at (0, 0) and call page.bringToFront() before timing the success toast's 10 s dismissal.

**Pattern:**

```ts
import { announceUnshared, announceUnshareRefused } from "@/components/molecules/RevocationStatement";

const [bounds, setBounds] = useState<Record<string, number>>({});

const unshare = useMutation(
  trpc.documents.unshare.mutationOptions({
    onSuccess: (data) => {
      setLinks((prev) => ({ ...prev, [data.documentId]: undefined }));
      setBounds((prev) => ({ ...prev, [data.documentId]: data.revocationSlaSeconds }));
      announceUnshared(data.documentId, data.revocationSlaSeconds);
      return Promise.all([ /* the two BFF13-002 invalidations, byte-unchanged */ ]);
    },
    onError: (_error, variables) => announceUnshareRefused(variables.id),
  }),
);

return { links, bounds, pending: share.isPending || unshare.isPending, toggle /* unchanged */ };
```

**Pattern source:** `packages/web/components/library/useShareMutation.ts:61-73 (the onSuccess this extends); packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts:176-260 (stop/respawn)`

**Anti-pattern:** toast.add or any copy in the hook; announcing from onMutate or onSettled; passing error.message or a code to the refusal; invalidating or clearing links/bounds on error; a client `60`; a fresh toast id per call; a second writer of useShareMutation.ts; making the device unreachable with page.route, a network cut or an ORIGIN_BASE_URL swap instead of a process stop; a non-detached respawn that dies with the runner.

## AGENT INSTRUCTIONS (TDD Flow)

Write the spec FIRST, once DESIGN14-001 and E2E14-001 have landed. Run it against the unchanged hook: both tests must fail (no toast on refusal; no announcement on success). Capture that RED under `.tmp/BFF14-002/cycle-1/red/`. Then make the minimal hook change and turn both GREEN. Also prove the priority fact in the RED cycle: run AC-4 against a throwaway `announceUnshared` without `priority` if DESIGN14-001 ever lands without it (it fails on role `alertdialog`), and discard that variant. Never write the hook change before its RED is on disk. Run only after gate step 30's external-origin switch; build on private ports and a private cluster if a sibling lane holds 8788/14112/55414.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (DESIGN14-001 landed, hook unchanged) | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep "BFF14-002"` | both tests fail: test 1 waiting for `The link may still work` (0 toasts; the press is silent), test 2 waiting for the announcement (the row leaves the Shared list with nothing stated); output captured under .tmp/BFF14-002/cycle-1/red/ |
| GREEN (lane, gate step 31) | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep "BFF14-002"` | exit 0 and `2 passed` |
| evidence (gate step 32) | `sed -n '1,3p' ".tmp/sprint-14-revocation-is-one-click-and-a-stated-bound/e2e-evidence/bff14-002-refused-unshare.json"; "$PG18/psql" "$DATABASE_URL" -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"` | exactly the four lines gate step 32 lists, the last being `f\|NULL` |
| governed surface policy | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` | exit 0 |
| hook contract | `grep -c "announceUnshared(data.documentId, data.revocationSlaSeconds)" packages/web/components/library/useShareMutation.ts; grep -c "announceUnshareRefused(variables.id)" packages/web/components/library/useShareMutation.ts; grep -nE "documents\.search\|onMutate\|onSettled\|setQueryData\|toast\.add\|error\.message\|revalidatePath\|router\.refresh" packages/web/components/library/useShareMutation.ts` | first prints `1`, second prints `1`, third prints nothing |
| sprint-13 row flow unmodified (gate step 12, held R5 world, before step 30) | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/toggled-row-state.spec.ts --project=chromium --grep "UC-SHARE-02/a-toggled-row-changes-state-immediately-and-warns-against-re-sharing"` | `1 passed`, exit 0 |
| sprint-13 invalidation lane unmodified (gate step 13, held R5 world, before step 30) | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" HOLO_DANGEROUS_ALLOW_PROD_DB=1 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts --project=chromium` | exit 0 with every test passing: the file holds 4 tests (BFF13-002 AC-1..AC-4), so `4 passed` (step 13's `2 passed` literal is stale; see NOTES) |
| world restored | `"$PG18/psql" "$DATABASE_URL" -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"; "$PG18/psql" "$DATABASE_URL" -Atc "select count(*) filter (where is_public), count(*) filter (where not is_public), count(*) filter (where share_token like 'mcp-%' and share_token not like 'mcp-00000000-0000-4000-8000-%') from documents"` | exactly `f\|NULL` then `26\|174\|0` |
| lint (web) | `pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error components/library/useShareMutation.ts e2e/sprint-14/bff14-002-refused-unshare.spec.ts` | exit 0 |
| typecheck (web) | `pnpm --filter @holocron/web typecheck` | exit 0 |
| boundaries (web) | `pnpm --filter @holocron/web fallow:boundaries` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED (plus the .tmp/BFF14-002/** logs flagged in NOTES) |

## AGENT ASSIGNMENT

- planner `trpc-planner` / implementer `trpc-implementer` / reviewer `trpc-reviewer`
- Rationale: The change is TanStack Query mutation wiring on CAP-BFF-04's share hook: onSuccess state and statement, onError refusal, invalidations unchanged. AGENTS.md gives that to the trpc lens, and ruling C makes this task the hook's only writer.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/BFF14-002/cycle-N/`
- `.tmp/sprint-14-revocation-is-one-click-and-a-stated-bound/e2e-evidence/bff14-002-refused-unshare.json` with records 1-4 from the GREEN run
- every verification gate above run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- Every AC proven against the real Worker, the real origin process and Postgres, with its negative control demonstrably failing the stated way
- Every `verify` selects this task's own spec and exactly one test
- The hook holds wiring and state only (hook contract gate), and the share path and invalidations are byte-unchanged
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED
- No contradiction with rulings A, B, C, D or G in FUSION-R2.md

## DEPENDENCIES

- Depends on: E2E14-001, DESIGN14-001
- Blocks: LIB14-001, E2E14-002, E2E14-003, E2E14-004, EDGE14-001

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/nextjs-testing-rules/README.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

WRITE SCOPE (moved out of write_allowed, which now carries bare `(NEW)` / `(MODIFY)` entries only): packages/web/components/library/useShareMutation.ts: `bounds` state + unshare onSuccess announce + unshare onError announce; the share path, the links map and the invalidations stay byte-unchanged; packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts: the one refusal lane, replacing LIB14-002's lib14-002-refused-unshare.spec.ts (which never existed); .tmp/sprint-14-revocation-is-one-click-and-a-stated-bound/e2e-evidence/bff14-002-refused-unshare.json: the lane's evidence records 1-4. || LANE SHAPE FOLLOWS THE FUSED GATE (steps 31-32), not the round-2 brief's two independent tests. Both tests run on `/library?share=shared` on one shared page. Test 1 is the refusal (AC-2, AC-3). Test 2 respawns the origin detached and retries, replacing the refusal in place, and reads the announcement after the row leaves (AC-1, AC-4). The brief's separate Shared-view settled test is folded into test 2, and every assertion the brief named is kept: records 1-3 match step 32's lines exactly, and record 4 carries the rest. || AC-1 is the happy path and PRIMARY. It lives in the second test because the success must replace the refusal on the same page. Test titles carry two grep tokens each, so each AC's verify selects one test. || REFUSAL CODE RISK: step 32 pins `refusal_code: SERVICE_UNAVAILABLE`. The harness fronts the origin with its wire-capture TCP pass-through, so a stopped origin can reach the BFF as a destroyed socket rather than a refused connect. Both arrive as a network TypeError, which transportFacts classifies as connect_refused and so SERVICE_UNAVAILABLE. If the implementer observes a different classified code, record it in RED/GREEN and raise a scope_impact to correct step 32's literal. Never weaken the copy assertion: ruling B's copy is fixed and does not depend on the code. || PRIORITY MERGE FACT (verified in Base UI source; EXPANSION-CONTEXT round-2 finding): a same-id add() merges `{...prevToast, ...updates}`, so a leftover `priority:'high'` would render the success as role=alertdialog with aria-hidden=true. DESIGN14-001 passes `priority: 'low'` (fallback: close then add), and AC-4 fails otherwise. || `bounds` is proven downstream: it has no surface until LIB14-001 plumbs it, so E2E14-002 record 2 (row hook data-bound-seconds 60), E2E14-003 and journey leg 6 prove it. This lane never asserts the row variant. || STALE LITERAL (orchestrator-owned, not changed here): gate step 13 expects `2 passed` from packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts, but that file holds 4 tests (BFF13-002 AC-1..AC-4; its own GREEN recorded `4 passed`). The regression gate here expects `4 passed`. || Merged from LIB14-002 (its onError and its refusal lane) and from the useShareMutation.ts edits formerly in DESIGN14-001, DESIGN14-002 and LIB14-001 (ruling C). The spec path replaces LIB14-002's lib14-002-refused-unshare.spec.ts, which never existed, so nothing is superseded. || RUN ORDER: after gate step 30's external-origin switch; serial with every other document-200 lane (ruling D). || WRITE-ALLOWED FLAG: the RED/GREEN logs under `.tmp/BFF14-002/**` are not listed in CONSOLIDATED.json's write_allowed. They are flagged for the orchestrator (BFF13-002 precedent).

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "BFF14-002", "tdd_mode": "red_first", "verification_policy": {"requires_tests": true, "requires_red_evidence": true, "requires_seeded_evidence": true}, "fixtures": {"r5_gate_world_external_origin": {"description": "The R5 search world from gate steps 1-29, kept and re-held in external-origin mode by gate step 30: the real origin started by hand on 127.0.0.1:14112 with its pid in /tmp/s14-origin.pid, the built Worker on 127.0.0.1:8788, database holocron_test_s14_gate on the private cluster 127.0.0.1:55414", "seed_method": "cli", "records": ["`HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key PORT=14112 nohup bun packages/platform/src/index.ts >/tmp/s14-origin.log 2>&1 & echo $! >/tmp/s14-origin.pid` then `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:14112/health` prints `200`", "`E2E_ORIGIN_MODE=external E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-seed --no-playwright --hold` prints `e2e-web: origin preflight passed` and a line starting `e2e-web: holding`, with no `seed gate passed` line", "`psql -Atc \"select count(*), count(*) filter (where is_public) from documents\"` prints exactly `200|26`", "`psql -Atc \"select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'\"` prints `f|NULL` (E2E14-001's ensureDoc200Private heals a `t|<token>` left by a crashed run)"]}, "operator_session_real_form": {"description": "The operator signed in through the REAL /sign-in form by E2E14-001's re-exported signIn(page); the session cookie is minted by BetterAuth into real D1", "seed_method": "ui_flow", "records": ["signIn(page) drives `[data-testid=\"sign-in-form\"]` with `operator@holocron.local` / `holocron-e2e-operator` and lands on `/chats`", "the browser context is created with an empty storage state; no cookie is added by the spec"]}, "doc200_shared_warm_in_shared_view": {"description": "Document 200 shared through its own row's `···` menu on unfiltered /library (never a database write), its public link warmed at the edge, and the page then on the Shared view", "seed_method": "ui_flow", "records": ["on `/library`, `[data-testid=\"library-row\"][data-document-id=\"00000000-0000-4000-8000-b000000000c8\"]` → `···` → `Share` produces one `documents.share` answer; `psql -Atc \"select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'\"` prints `t|mcp-` followed by a uuid (token T)", "E2E14-001's `probePublic(T)` twice: the second answer reads status `200` and `x-holocron-cache: HIT`", "`page.goto('/library?share=shared')` lists `[data-testid=\"library-row\"][data-document-id=\"00000000-0000-4000-8000-b000000000c8\"]` whose `[data-share-affordance=\"pip\"]` aria-label reads `Shared`"]}, "refusal_on_screen": {"description": "The state AC-2's test leaves on the shared page: the refused unshare's toast on screen, document 200 still public and listed, the origin stopped. When the AC-1/AC-4 test runs alone it arranges this first through the same helper (share via the row, warm, stop, press Unshare)", "seed_method": "ui_flow", "records": ["exactly one `[data-slot=\"toast\"][data-type=\"error\"]` titled `The link may still work` on `/library?share=shared`", "`psql -Atc \"select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'\"` prints `t|` followed by T", "`curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:14112/health` prints `000` (the origin process is stopped)"]}}, "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN the refusal toast `The link may still work` on the same page (`/library?share=shared`, no reload), document 200 still `t|<T>` and listed, and the origin stopped WHEN the origin is respawned DETACHED with the gate's boot command (pidfile rewritten, /health `200`) and `Unshare` is pressed once on document 200's row in the Shared view THEN exactly one documents.unshare operation goes out and its answer carries `revocationSlaSeconds` `60`; zero sampled frames show `[data-share-affordance=\"revocation-bound\"][data-document-id=\"00000000-0000-4000-8000-b000000000c8\"]` before that request's responseEnd and the ANNOUNCEMENT hook is present within `1000` ms after it; the page still holds exactly ONE `[data-slot=\"toast\"]`, now `data-type=\"success\"` with title `Unshared`, whose announcement hook reads `data-bound-seconds=\"60\"` and exactly `The public link stops working within 60 seconds. Sharing again later makes a new link; this one stays withdrawn.`; after the list refetch document 200 has `0` rows in the Shared view while the announcement is still attached; no reload happened; psql reads `f|NULL`", "flow_ref": null, "test_file": "packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts", "test_function": "BFF14-002 AC-1", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep \"BFF14-002 AC-1\"", "test_tier": "e2e", "verification_service": "real chromium (1440x1000) on the held built Worker 127.0.0.1:8788 over the real origin process on 127.0.0.1:14112 started by hand with its pid in /tmp/s14-origin.pid (external-origin mode), the real /api/trpc ndjson stream watched with page.on('request') / page.on('response') and Resource Timing, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate", "unit_test_justified": null, "surface_policy": ".spec/e2e-policy/operator-shell-surface.json", "scenario": {"primary": true, "tier": "visible", "test_tier": "e2e", "verification_service": "real chromium (1440x1000) on the held built Worker 127.0.0.1:8788 over the real origin process on 127.0.0.1:14112 started by hand with its pid in /tmp/s14-origin.pid (external-origin mode), the real /api/trpc ndjson stream watched with page.on('request') / page.on('response') and Resource Timing, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate", "topology": "single-node", "negative_control": {"would_fail_if": ["the hook never calls announceUnshared (today's code): the row leaves the Shared list with nothing stated, so 0 announcement hooks exist", "the statement is optimistic (fired in onMutate or before the answer): a hook frame appears before the documents.unshare responseEnd", "the announcement is added under a fresh id instead of `unshare-<documentId>`: 2 toasts, the red refusal left beside the success", "announceUnshared receives an empty or static value instead of the answer's number: `data-bound-seconds` is not `60`", "the unshare invalidation is removed (a no-op onSuccess): the row stays in the Shared list"]}, "evidence": {"artifact_type": "event_log", "required_capture": true}, "cases": [{"start_ref": "refusal_on_screen", "action": {"actor": "user (the signed-in operator in real chromium)", "steps": ["respawn the origin with `spawn('bun', ['packages/platform/src/index.ts'], {detached: true})` (PORT=14112, HOLO_KEY_WEB, HOLO_KEY_MCP, and the inherited DATABASE_URL / HOLO_DANGEROUS_ALLOW_PROD_DB / FLEET_URL), `child.unref()`, write the new pid to /tmp/s14-origin.pid, and wait for GET `/health` `200`", "call E2E14-001's `probePublic(T)` and record its status", "arm a requestAnimationFrame sampler (page.evaluate) recording performance.now() and the count of `[data-share-affordance=\"revocation-bound\"][data-document-id=\"00000000-0000-4000-8000-b000000000c8\"]` each frame, a window sentinel, and a page.on('request') counter of documents.unshare and documents.list operations (batch path split on `,`)", "without reloading, open `[data-testid=\"library-row\"][data-document-id=\"00000000-0000-4000-8000-b000000000c8\"]` → `···` → `Unshare` once", "read `revocationSlaSeconds` from the documents.unshare ndjson chunk and that request's Resource Timing `responseStart` / `responseEnd`", "wait 3000 ms, then read the toasts, the announcement hook, document 200's row count on `/library?share=shared`, the sentinel and `psql -Atc \"select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'\"`"]}, "end_state": {"must_observe": ["exactly `1` documents.unshare operation, whose answer carries `revocationSlaSeconds` `60`", "`0` sampled frames with the revocation-bound hook before responseEnd, and the hook present within `1000` ms after it", "exactly `1` `[data-slot=\"toast\"]`, now `data-type=\"success\"` with `[data-slot=\"toast-title\"]` `Unshared`", "its `[data-share-affordance=\"revocation-bound\"][data-variant=\"announcement\"]` has `data-bound-seconds=\"60\"` and text exactly `The public link stops working within 60 seconds. Sharing again later makes a new link; this one stays withdrawn.`", "document 200 has `0` rows on `/library?share=shared` after the refetch while that announcement is still attached", "the window sentinel survives (`reloads: 0`) and psql prints `f|NULL`"], "must_not_observe": ["the error toast `The link may still work` still attached beside the success (2 toasts)", "a revocation-bound hook in any frame before responseEnd", "no announcement at all (0 hooks) after the row leaves the Shared list", "a `data-bound-seconds` other than `60`", "psql still reading `t` after the answer"]}}]}, "maps_to_ac": null}, {"id": "AC-2", "type": "acceptance_criterion", "primary": false, "description": "GIVEN document 200 shared through its row menu (token T), its public link warm (`HIT`), and the signed-in page on `/library?share=shared` listing its row as `Shared` WHEN the real origin is SIGTERMed through E2E_ORIGIN_PID_FILE (port 14112 then refuses) and the row's `···` → `Unshare` is pressed once THEN the documents.unshare ndjson chunk carries an error whose `data.code` is `SERVICE_UNAVAILABLE`; exactly one `[data-slot=\"toast\"]` renders with `data-type=\"error\"`, title exactly `The link may still work` and description exactly `Your holocron didn't confirm the unshare. Try again — repeating it is safe.`; it is still attached `12` s later; there is no `[data-share-affordance=\"revocation-bound\"][data-document-id=\"00000000-0000-4000-8000-b000000000c8\"]` and no toast text matching `/\\d+\\s*seconds/`", "flow_ref": null, "test_file": "packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts", "test_function": "BFF14-002 AC-2", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep \"BFF14-002 AC-2\"", "test_tier": "e2e", "verification_service": "real chromium (1440x1000) on the held built Worker 127.0.0.1:8788 over the real origin process on 127.0.0.1:14112 started by hand with its pid in /tmp/s14-origin.pid (external-origin mode), the real /api/trpc ndjson stream watched with page.on('request') / page.on('response') and Resource Timing, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate", "unit_test_justified": null, "surface_policy": ".spec/e2e-policy/operator-shell-surface.json", "scenario": {"primary": false, "tier": "visible", "test_tier": "e2e", "verification_service": "real chromium (1440x1000) on the held built Worker 127.0.0.1:8788 over the real origin process on 127.0.0.1:14112 started by hand with its pid in /tmp/s14-origin.pid (external-origin mode), the real /api/trpc ndjson stream watched with page.on('request') / page.on('response') and Resource Timing, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate", "topology": "single-node", "negative_control": {"would_fail_if": ["onError is absent (today's hook): the press is silent and 0 toasts render", "onError interpolates error.message: the description reads `The device is not answering…` instead of the fixed sentence", "the refusal states a bound (a copy of the success path): a revocation-bound hook or `60 seconds` appears", "the refusal toast is timed like the success: it is gone before 12 s"]}, "evidence": {"artifact_type": "event_log", "required_capture": true}, "cases": [{"start_ref": "doc200_shared_warm_in_shared_view", "action": {"actor": "user (the signed-in operator in real chromium)", "steps": ["read the pid from E2E_ORIGIN_PID_FILE, confirm it is alive, send SIGTERM, and poll until 127.0.0.1:14112 refuses (fail closed with a named remedy if the kill cannot be confirmed)", "arm a page.on('response') reader for the documents.unshare batch and a page.on('request') counter of documents.list operations", "open `[data-testid=\"library-row\"][data-document-id=\"00000000-0000-4000-8000-b000000000c8\"]` → `···` → `Unshare` once and wait for the documents.unshare response", "read the ndjson chunk's `error.data.code`, count `[data-slot=\"toast\"]`, and read its `data-type`, `[data-slot=\"toast-title\"]` and `[data-slot=\"toast-description\"]`", "count `[data-share-affordance=\"revocation-bound\"][data-document-id=\"00000000-0000-4000-8000-b000000000c8\"]` and the toast texts matching `/\\d+\\s*seconds/`; wait 12 s with the pointer parked outside the toast viewport and count the toast again"]}, "end_state": {"must_observe": ["the documents.unshare ndjson chunk carries `error.data.code` `SERVICE_UNAVAILABLE`", "exactly `1` `[data-slot=\"toast\"]` with `data-type=\"error\"`", "its title is exactly `The link may still work` and its description is exactly `Your holocron didn't confirm the unshare. Try again — repeating it is safe.`", "the same toast is still attached `12` s later"], "must_not_observe": ["`0` toasts after the refused press (a silent failure)", "a `[data-share-affordance=\"revocation-bound\"]` for document 200", "any toast text matching `/\\d+\\s*seconds/`", "`The device is not answering` in the toast (the device message instead of the fixed copy)"]}}]}, "maps_to_ac": null}, {"id": "AC-3", "type": "acceptance_criterion", "primary": false, "description": "GIVEN the same refused unshare as AC-2 (document 200 shared as token T, link warm, origin stopped) WHEN the refused documents.unshare response has arrived THEN the row's pip still reads `Shared` with the word `Public`; `0` documents.list operations follow in the next 3000 ms; psql reads `t` with the same token T; E2E14-001's probePublic(T) answers `200` (the warm edge copy, so the link still resolves)", "flow_ref": null, "test_file": "packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts", "test_function": "BFF14-002 AC-3", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep \"BFF14-002 AC-3\"", "test_tier": "e2e", "verification_service": "real chromium (1440x1000) on the held built Worker 127.0.0.1:8788 over the real origin process on 127.0.0.1:14112 started by hand with its pid in /tmp/s14-origin.pid (external-origin mode), the real /api/trpc ndjson stream watched with page.on('request') / page.on('response') and Resource Timing, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate", "unit_test_justified": null, "surface_policy": ".spec/e2e-policy/operator-shell-surface.json", "scenario": {"primary": false, "tier": "visible", "test_tier": "e2e", "verification_service": "real chromium (1440x1000) on the held built Worker 127.0.0.1:8788 over the real origin process on 127.0.0.1:14112 started by hand with its pid in /tmp/s14-origin.pid (external-origin mode), the real /api/trpc ndjson stream watched with page.on('request') / page.on('response') and Resource Timing, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate", "topology": "single-node", "negative_control": {"would_fail_if": ["onError invalidates (an onSettled variant): documents.list operations follow the refusal and the list drops to the asleep state", "an optimistic flip: the pip reads `Unshared` although psql reads `t`", "the client writes despite the error (a stub that nulls locally): psql reads `f|NULL` or the row loses its address"]}, "evidence": {"artifact_type": "db_query", "required_capture": true}, "cases": [{"start_ref": "doc200_shared_warm_in_shared_view", "action": {"actor": "user (the signed-in operator in real chromium)", "steps": ["after the refused documents.unshare response, count documents.list operations for 3000 ms", "read `[data-testid=\"library-row\"][data-document-id=\"00000000-0000-4000-8000-b000000000c8\"]`'s `[data-share-affordance=\"pip\"]` aria-label and the row word", "read `psql -Atc \"select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'\"`", "call E2E14-001's `probePublic(T)` and record status and `x-holocron-cache`"]}, "end_state": {"must_observe": ["`0` documents.list operations in the 3000 ms after the refused response, with the row still listed", "the pip aria-label reads `Shared` and the row word reads `Public`", "psql prints `t|` followed by the same token T", "`/d/T` answers `200` with `x-holocron-cache: HIT`"], "must_not_observe": ["the pip reading `Unshared` after the refusal", "psql reading `f|NULL` after the refusal", "`/d/T` answering `404` while the operator was told the link may still work", "the `your holocron is asleep` banner replacing the rows (an empty list)"]}}]}, "maps_to_ac": null}, {"id": "AC-4", "type": "acceptance_criterion", "primary": false, "description": "GIVEN the success from AC-1, which replaced the refusal under the same id `unshare-<documentId>` WHEN the lane reads the success toast root's attributes, parks the pointer outside the toast viewport with the page in front, and watches the toast for 12 s THEN the success toast root has role `dialog` and no `aria-hidden=\"true\"`, it is detached within `12` s of turning into `Unshared` (its 10 s timeout, not the refusal's 0), `/d/T` answered `200` after the respawn and before the retry, and record 4 carries numeric `response_start_ms`, `response_end_ms` and `statement_first_frame_ms`", "flow_ref": null, "test_file": "packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts", "test_function": "BFF14-002 AC-4", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep \"BFF14-002 AC-4\"", "test_tier": "e2e", "verification_service": "real chromium (1440x1000) on the held built Worker 127.0.0.1:8788 over the real origin process on 127.0.0.1:14112 started by hand with its pid in /tmp/s14-origin.pid (external-origin mode), the real /api/trpc ndjson stream watched with page.on('request') / page.on('response') and Resource Timing, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate", "unit_test_justified": null, "surface_policy": ".spec/e2e-policy/operator-shell-surface.json", "scenario": {"primary": false, "tier": "visible", "test_tier": "e2e", "verification_service": "real chromium (1440x1000) on the held built Worker 127.0.0.1:8788 over the real origin process on 127.0.0.1:14112 started by hand with its pid in /tmp/s14-origin.pid (external-origin mode), the real /api/trpc ndjson stream watched with page.on('request') / page.on('response') and Resource Timing, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate", "topology": "single-node", "negative_control": {"would_fail_if": ["announceUnshared omits `priority`, so the refusal's `priority:'high'` survives Base UI's same-id merge: the success renders as `role=\"alertdialog\"` with `aria-hidden=\"true\"`, hidden from assistive tech", "the success keeps the refusal's `timeout: 0` (a merge without a timeout): it is still attached 12 s later", "the respawned origin is not serving (a no-op respawn): `/d/T` or the retry fails"]}, "evidence": {"artifact_type": "event_log", "required_capture": true}, "cases": [{"start_ref": "refusal_on_screen", "action": {"actor": "user (the signed-in operator in real chromium)", "steps": ["after AC-1's retry, read the success toast root's `role` and `aria-hidden`", "call `page.bringToFront()`, move the pointer to (0, 0), and poll `[data-slot=\"toast\"]` for 12 s", "append record 4 to the evidence file: the refusal's 12 s persistence, the post-respawn probePublic status, role, aria-hidden, the detach time, and the three timestamps"]}, "end_state": {"must_observe": ["the success toast root has role `dialog`", "`aria-hidden` is absent (null) on the success toast root", "the success toast is detached within `12` s after it turned into `Unshared`", "`/d/T` answered `200` after the respawn and before the retry", "record 4 carries numeric `response_start_ms`, `response_end_ms` and `statement_first_frame_ms`"], "must_not_observe": ["role `alertdialog` on the success toast", "`aria-hidden=\"true\"` on the success toast", "the success toast still attached after 12 s (timeout 0 survived)", "an empty record 4 (no timestamps)"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "The announcement's `data-bound-seconds` equals the documents.unshare answer's revocationSlaSeconds when the retry succeeds.", "maps_to_ac": "AC-1", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep \"BFF14-002 AC-1\""}, {"id": "TC-2", "type": "test_criterion", "description": "The count of sampled frames showing the revocation-bound hook before the documents.unshare responseEnd equals 0.", "maps_to_ac": "AC-1", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep \"BFF14-002 AC-1\""}, {"id": "TC-3", "type": "test_criterion", "description": "The count of `[data-slot=\"toast\"]` elements equals 1 after the success replaces the refusal.", "maps_to_ac": "AC-1", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep \"BFF14-002 AC-1\""}, {"id": "TC-4", "type": "test_criterion", "description": "The error toast title equals `The link may still work` after a refused documents.unshare.", "maps_to_ac": "AC-2", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep \"BFF14-002 AC-2\""}, {"id": "TC-5", "type": "test_criterion", "description": "The count of revocation-bound hooks for document 200 equals 0 after a refused documents.unshare.", "maps_to_ac": "AC-2", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep \"BFF14-002 AC-2\""}, {"id": "TC-6", "type": "test_criterion", "description": "The count of documents.list operations equals 0 in the 3000 ms after a refused documents.unshare.", "maps_to_ac": "AC-3", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep \"BFF14-002 AC-3\""}, {"id": "TC-7", "type": "test_criterion", "description": "psql reads `t` for document 200 after a refused documents.unshare.", "maps_to_ac": "AC-3", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep \"BFF14-002 AC-3\""}, {"id": "TC-8", "type": "test_criterion", "description": "The success toast's `role` attribute equals `dialog` after it replaces a refusal under the same id.", "maps_to_ac": "AC-4", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s14-origin.pid HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep \"BFF14-002 AC-4\""}]}
-->
