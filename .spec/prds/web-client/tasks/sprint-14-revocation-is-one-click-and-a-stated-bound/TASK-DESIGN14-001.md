# DESIGN14-001 — The unshare statement has one presentational source: the row sentence, the announcement toast and the refusal toast

> Sprint: [`sprint-14-revocation-is-one-click-and-a-stated-bound`](./SPRINT.md) · Sequence: 14 · Wave: A
> AGENT: planner=frontend-designer | implementer=frontend-designer | reviewer=nextjs-reviewer
> POINTS: 2 · TYPE: DESIGN · PRIORITY: P0
> Status: ⬜ Pending
> PROPOSED-BY: frontend-designer · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=frontend-designer | implementer=frontend-designer | reviewer=nextjs-reviewer

Proposed By: frontend-designer

## BACKGROUND

**Problem.** At d12eeddb9 a row unshare tells the operator nothing (no bound, no confirmation), and a refused unshare is silent. Rulings A and B fixed the surfaces and words; nothing renders them.

**Why it matters.** The reworded gate requires the operator to be told at that moment that the link stops working within 60 seconds (UC-SHARE-03 AC-2). An unseen refusal is the worst outcome in this UC.

**Current.** RevocationStatement.tsx does not exist. LibraryRow.tsx:120-136 fills the URL readout slot only for a shared row. toast.tsx:16 holds the one Base UI manager; the Toaster is mounted at app/(app)/layout.tsx:103. In Base UI 1.7.0, a same-id `add()` merges into the previous toast, a `high` toast is an `alertdialog`, `aria-hidden` while unfocused, with a hidden `role="alert"` copy, and a `low` toast is a `dialog` in the polite region (ToastRoot.mjs:412-420, ToastViewport.mjs:178-228).

**Desired.** One module with three exports, one LibraryRow prop, one `Withdrawn` story, one gated spec.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: keep RevocationStatement.tsx presentation-only: it imports `toast` from `@/components/ui/toast` and nothing that holds state or data (no tRPC, TanStack Query, useShareMutation, hooks or server modules).
- MUST: render every statement through `RevocationBound`, the ONE source of the hook `[data-share-affordance="revocation-bound"]` with `data-document-id`, `data-bound-seconds` and `data-variant` (`row` | `announcement`); the number is only the `seconds` the caller passes (the answer's `revocationSlaSeconds`).
- MUST: pass `priority: 'low'` explicitly in `announceUnshared`: Base UI's same-id `add()` merges `{...prevToast, ...updates}`, so a refusal's `high` would otherwise survive and render the success as `alertdialog` + `aria-hidden` (round-2 finding).
- NEVER: render inside `ShareStatePip` / `[data-share-affordance="pip"]` (sprint 13 toggled-row-state.spec.ts:497-508 pins it empty on an unshared row).
- NEVER: animate or count down: no transition, keyframes, timer or changing number (07-ui-infrastructure.md: stated in text, not animated).
- NEVER: put a number, `seconds` or `error.message` in the refusal (ruling B), and never add a bound to the `Unshare` menu item (ruling MENU).
- STRICTLY: these literals: row `The public link stops working within {n} seconds.`; announcement title `Unshared`, text `The public link stops working within {n} seconds. Sharing again later makes a new link; this one stays withdrawn.`, id `unshare-<documentId>`, type `success`, priority `low`, timeout `10_000`; refusal title `The link may still work`, description `Your holocron didn't confirm the unshare. Try again — repeating it is safe.`, type `error`, priority `high`, timeout `0`, same id.
- STRICTLY: the spec uses only the real /sign-in form, the row menu and the real sign-out route, observes with page.waitForResponse and locators, reads psql SELECT-only, and never uses page.route, context.route, addInitScript, addCookies, storageState paths, INSERT or test.skip; document 200 only, serial, `ensureDoc200Private(page)` first and in every finally.

## SPECIFICATION

**Objective:** Give the unshare statement one presentational source (`RevocationBound` plus two toast helpers in `RevocationStatement.tsx`, and LibraryRow's `withdrawnWithinSeconds` slot) so the row sentence, the `Unshared` announcement and the refusal toast read the ruled words, carry one DOM hook, and never touch the pip.

**Success state:** With BFF14-002 and LIB14-001 landed, one Unshare of document 200 on /library leaves one row sentence `The public link stops working within 60 seconds.` (data-bound-seconds 60, in the address slot, unanimated, title unmoved, pip empty) and one polite `Unshared` toast that leaves after 10 s. A signed-out Unshare shows one sticky `The link may still work` toast, no hook, and psql `t|mcp-<uuid>`. A retry after signing back in replaces it in place with a polite success. The world ends `f|NULL`, `26|174`.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **revocation_gate_world_held** (cli): The R5 search world held by gate steps 1-8 on the private cluster 127.0.0.1:55414, database holocron_test_s14_gate, HOLO_DANGEROUS_ALLOW_PROD_DB=1; never holocron_nonprod
  - `E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `e2e-web: seed gate passed in <seconds>s (documents=200 document_assets=6)`
  - psql world counts print `200|26|174` and document 200 prints `f|NULL`
- **doc200_shared_through_the_row** (ui_flow): Signed in through the real /sign-in form; document 200 shared by its own row's `···` `Share` on unfiltered /library, never by a database write
  - `/library` renders `50` `[data-testid="library-row"]` rows with document 200 first
  - `psql -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"` prints `t|mcp-` followed by a uuid; the row shows a `[data-share-url]` readout beginning `https://docs.holocrnlib.com/d/mcp-`
- **doc200_shared_then_signed_out** (public_api): doc200_shared_through_the_row, then the session ended through the real BetterAuth route while /library stays rendered (BFF13-002 AC-4 precedent)
  - `page.request.post('/api/auth/sign-out')` answers `200`; the page stays on `/library` with document 200's pip reading `Shared`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — one row unshare leaves one row sentence with the answer's number in the address slot, outside the pip, unanimated

**GIVEN** document 200 shared through its own row on unfiltered /library (`t|mcp-<uuid>`, `[data-share-url]` showing), with BFF14-002 and LIB14-001 landed  
**WHEN** the row's `···` menu `Unshare` is pressed once  
**THEN** within 1000 ms of the documents.unshare response the row holds exactly one `[data-share-affordance="revocation-bound"][data-variant="row"]` reading `The public link stops working within 60 seconds.` with `data-bound-seconds` equal to the answer's `revocationSlaSeconds` (60), at the readout's former left edge (within 0.5 px), with the row date's font-size and colour and no animation; the title x moved at most 0.5 px; the pip reads `Unshared` with no text; the page holds 1 row hook across 50 rows; psql `f|NULL`

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts` |
| Test function | `DESIGN14-001 AC-1` |
| Tier | `e2e` |
| Verification service | real chromium, held built Worker :8788, real device origin :14112, R5 world on 127.0.0.1:55414/holocron_test_s14_gate, real Base UI Toaster, read-only psql |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium --grep "DESIGN14-001 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium, held built Worker :8788, real device origin :14112, R5 world on 127.0.0.1:55414/holocron_test_s14_gate, real Base UI Toaster, read-only psql
- **negative control** — would fail if:
  - LibraryRow omits the sentence, so `0` row hooks appear (the d12eeddb9 signature)
  - the sentence is a static label on every unshared row, so `50` row hooks show instead of `1`
  - the sentence renders inside the pip or animates, so the pip text is non-empty or animation-name is not `none`
- **evidence**: screenshot (capture required: True)
- **case 1** — start `doc200_shared_through_the_row` · actor: user
  - step: `ensureDoc200Private(page)`, sign in, `page.goto('/library')` at 1440x1000, share document 200 from its row; record the `[data-share-url]` box, the title x and the date span's computed font-size and colour
  - step: press `Unshare` once; read `revocationSlaSeconds` from the documents.unshare response (page.waitForResponse)
  - step: within 1000 ms read the row hook, the pip, the page-wide row-hook count, the title x and psql; screenshot; `finally`: `ensureDoc200Private(page)`
  - must_observe: exactly `1` `[data-share-affordance="revocation-bound"][data-variant="row"]` in document 200's row, text `The public link stops working within 60 seconds.`, `data-bound-seconds` `60` equal to the answer
  - must_observe: left edge within `0.5` px of the old readout; font-size and colour equal the date span's; animation-name `none`
  - must_observe: title x moved at most `0.5` px; pip aria-label `Unshared` with empty text; `1` row hook across `50` rows
  - must_observe: psql prints `f|NULL`
  - must_not_observe: `0` revocation-bound elements after the response (the start signature)
  - must_not_observe: a revocation-bound element inside `[data-share-affordance="pip"]`
  - must_not_observe: more than `1` row hook on the page

</details>

### AC-2 — the settled unshare announces the same number in one polite `Unshared` toast that leaves after 10 s

**GIVEN** document 200 shared through its own row on unfiltered /library, the mouse parked away from the toast viewport, with BFF14-002 landed  
**WHEN** the row's `Unshare` is pressed once  
**THEN** exactly one `[data-slot="toast"]` shows `data-type="success"`, title `Unshared`, and one `[data-share-affordance="revocation-bound"][data-variant="announcement"]` with `data-bound-seconds` 60 reading `The public link stops working within 60 seconds. Sharing again later makes a new link; this one stays withdrawn.`; its root has role `dialog` and no `aria-hidden`, inside the polite `Notifications` region; no `[role="alert"]` copy exists; it is present at 6000 ms and gone at 12000 ms

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts` |
| Test function | `DESIGN14-001 AC-2` |
| Tier | `e2e` |
| Verification service | real chromium, held built Worker :8788, real device origin :14112, R5 world on 127.0.0.1:55414/holocron_test_s14_gate, real Base UI Toaster, read-only psql |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium --grep "DESIGN14-001 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium, held built Worker :8788, real device origin :14112, R5 world on 127.0.0.1:55414/holocron_test_s14_gate, real Base UI Toaster, read-only psql
- **negative control** — would fail if:
  - announceUnshared is a no-op, so `0` toasts appear after the unshare
  - the description is a plain string, so `0` announcement hooks exist
  - priority is `high`, or the timeout is static at 5000 ms or `0`, so the role is `alertdialog` or the 6000/12000 ms reads fail
- **evidence**: screenshot (capture required: True)
- **case 1** — start `doc200_shared_through_the_row` · actor: user
  - step: `ensureDoc200Private(page)`, sign in, `page.goto('/library')`, share document 200 from its row
  - step: `page.bringToFront()`, park the mouse top-left, press `Unshare`; read the answer's `revocationSlaSeconds`
  - step: read the toast (count, type, title, role, aria-hidden, hook, viewport aria-live) and any `[role="alert"]` copies; re-read at 6000 and 12000 ms; `finally`: `ensureDoc200Private(page)`
  - must_observe: exactly `1` `[data-slot="toast"]`, `data-type="success"`, title `Unshared`
  - must_observe: exactly `1` `[data-share-affordance="revocation-bound"][data-variant="announcement"]`, `data-bound-seconds` `60`, text `The public link stops working within 60 seconds. Sharing again later makes a new link; this one stays withdrawn.`
  - must_observe: root role `dialog`, no `aria-hidden`, inside `aria-live="polite"` `Notifications`; present at `6000` ms, absent at `12000` ms
  - must_not_observe: `0` toasts after the response (the start signature)
  - must_not_observe: root role `alertdialog`, or any `[role="alert"]` containing `The public link stops working`

</details>

### AC-3 — the row sentence follows share state and is session state, and a repeat announcement updates the one toast

**GIVEN** AC-1's end state: document 200 unshared, one row sentence and one `Unshared` toast showing  
**WHEN** within the toast's 10 s life the row is shared again and unshared again, then the page is reloaded  
**THEN** after the re-share the row has 0 row hooks and a new `https://docs.holocrnlib.com/d/mcp-<uuid>` readout (token differs, equals psql); after the second unshare it has exactly 1 row hook and the viewport exactly 1 toast; after `page.reload()` the pip reads `Unshared` and the page has 0 row hooks; psql `f|NULL` and `26|174`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts` |
| Test function | `DESIGN14-001 AC-3` |
| Tier | `e2e` |
| Verification service | real chromium, held built Worker :8788, real device origin :14112, R5 world on 127.0.0.1:55414/holocron_test_s14_gate, real Base UI Toaster, read-only psql |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium --grep "DESIGN14-001 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium, held built Worker :8788, real device origin :14112, R5 world on 127.0.0.1:55414/holocron_test_s14_gate, real Base UI Toaster, read-only psql
- **negative control** — would fail if:
  - the sentence is a static label, so it survives `page.reload()` and shows on `50` rows
  - each announcement uses a fresh id, so `2` toasts stack after the second unshare
  - the sentence ignores share state, so it stays beside the new `[data-share-url]`
- **evidence**: event_log (capture required: True)
- **case 1** — start `doc200_shared_through_the_row` · actor: user
  - step: as AC-1 up to the first `Unshare`; record token T1; t0 = first sight of the toast
  - step: within 10000 ms of t0: `Share` (token T2), then `Unshare`; read row hooks and toast count after each, failing with the elapsed ms if 10000 ms passes
  - step: `page.reload()`; read the pip, the row-hook count and psql; `finally`: `ensureDoc200Private(page)`
  - must_observe: after the re-share: `0` row hooks and a `https://docs.holocrnlib.com/d/mcp-` readout whose token T2 differs from T1
  - must_observe: after the second unshare: exactly `1` row hook (`data-bound-seconds` `60`) and exactly `1` `[data-slot="toast"]`
  - must_observe: after reload: pip `Unshared`, `0` row hooks; psql `f|NULL` and `26|174`
  - must_not_observe: `0` row hooks right after the second unshare answered
  - must_not_observe: `2` row hooks or `2` toasts after the second unshare

</details>

### AC-4 — a refused unshare shows one sticky assertive `The link may still work` toast, no bound, row unchanged

**GIVEN** document 200 shared through its row (token T), then the session ended with `page.request.post('/api/auth/sign-out')` (200) while /library stays rendered, with BFF14-002 landed  
**WHEN** the row's `Unshare` is pressed once  
**THEN** the answer carries tRPC code `UNAUTHORIZED`; exactly one toast shows `data-type="error"`, role `alertdialog`, title `The link may still work`, description `Your holocron didn't confirm the unshare. Try again — repeating it is safe.`, echoed in a visually hidden `[role="alert"]`; 0 revocation-bound elements exist and no toast text matches /\d+\s*seconds/; it is still present at 12000 ms; the pip reads `Shared`; psql still `t|` T

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts` |
| Test function | `DESIGN14-001 AC-4` |
| Tier | `e2e` |
| Verification service | real chromium, held built Worker :8788, real device origin :14112, R5 world on 127.0.0.1:55414/holocron_test_s14_gate, real Base UI Toaster, read-only psql |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium --grep "DESIGN14-001 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium, held built Worker :8788, real device origin :14112, R5 world on 127.0.0.1:55414/holocron_test_s14_gate, real Base UI Toaster, read-only psql
- **negative control** — would fail if:
  - announceUnshareRefused is a no-op, so `0` toasts appear and the operator is told nothing (the d12eeddb9 behaviour)
  - the refusal interpolates `error.message` or a bound, so its text contains `UNAUTHORIZED` or `seconds`
  - the refusal is static at a non-zero timeout or priority `low`, so it is gone at `12000` ms or has no `[role="alert"]` copy
- **evidence**: screenshot (capture required: True)
- **case 1** — start `doc200_shared_then_signed_out` · actor: user
  - step: `ensureDoc200Private(page)`, sign in, `page.goto('/library')`, share document 200 (token T); `page.request.post('/api/auth/sign-out')` answers `200`
  - step: press `Unshare` once; read the tRPC error code from the response body, not the HTTP status
  - step: read the toast, the `[role="alert"]` copy, the hook count, the pip and psql; re-read at 12000 ms; `finally`: sign in again, `ensureDoc200Private(page)`
  - must_observe: tRPC error code `UNAUTHORIZED`
  - must_observe: exactly `1` `[data-slot="toast"]`: `data-type="error"`, role `alertdialog`, title `The link may still work`, description `Your holocron didn't confirm the unshare. Try again — repeating it is safe.`
  - must_observe: a `[role="alert"]` containing `The link may still work`; the toast present at `12000` ms
  - must_observe: pip `Shared` with `Public`; psql `t|` followed by token T
  - must_not_observe: `0` toasts after the refused answer (the d12eeddb9 silence)
  - must_not_observe: any revocation-bound element, or toast text matching `/\d+\s*seconds/`

</details>

### AC-5 — a retry after the refusal replaces it in place with a polite success that leaves after 10 s

**GIVEN** AC-4's refusal toast on page one, document 200 at `t|` T  
**WHEN** a second tab of the same context signs in through the real /sign-in form and closes, and page one, never reloaded, presses `Unshare` again  
**THEN** exactly one toast remains: `data-type="success"`, title `Unshared`, role `dialog`, no `aria-hidden`; 0 `[role="alert"]` elements contain `The public link stops working`; exactly 1 announcement hook and 1 row hook carry `data-bound-seconds` 60; the toast is gone 12000 ms later; psql `f|NULL`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts` |
| Test function | `DESIGN14-001 AC-5` |
| Tier | `e2e` |
| Verification service | real chromium, held built Worker :8788, real device origin :14112, R5 world on 127.0.0.1:55414/holocron_test_s14_gate, real Base UI Toaster, read-only psql |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium --grep "DESIGN14-001 AC-5"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium, held built Worker :8788, real device origin :14112, R5 world on 127.0.0.1:55414/holocron_test_s14_gate, real Base UI Toaster, read-only psql
- **negative control** — would fail if:
  - announceUnshared omits `priority: 'low'`, so the merged success reads `alertdialog` with `aria-hidden="true"` and a hidden alert copy (`2` announcement hooks)
  - the helpers use different ids, so `2` toasts show
  - the refusal's static `timeout: 0` survives the merge, so the toast is present at `12000` ms
- **evidence**: screenshot (capture required: True)
- **case 1** — start `doc200_shared_then_signed_out` · actor: user
  - step: as AC-4 up to the refusal toast on page one
  - step: open a second tab, sign in through the real /sign-in form, close it; page one is never reloaded
  - step: press `Unshare` on page one; read the toast, `[role="alert"]` copies, both hooks and psql; re-read at 12000 ms; `finally`: `ensureDoc200Private(page)`
  - must_observe: exactly `1` `[data-slot="toast"]`: `data-type="success"`, title `Unshared`, role `dialog`, no `aria-hidden`
  - must_observe: exactly `1` announcement hook and `1` row hook, each `data-bound-seconds` `60`
  - must_observe: the toast absent at `12000` ms; psql `f|NULL`
  - must_not_observe: `2` toasts, or role `alertdialog` on the success
  - must_not_observe: `0` announcement hooks after the retry answered

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The count of row-variant revocation-bound elements in document 200's row equals 1 within 1000 ms after the documents.unshare response. | AC-1 | e2e | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium --grep "DESIGN14-001 AC-1"` |
| TC-2 | The success toast's root role equals `dialog` when a row unshare settles. | AC-2 | e2e | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium --grep "DESIGN14-001 AC-2"` |
| TC-3 | The count of `[data-slot="toast"]` elements equals 1 after a second unshare inside the first toast's lifetime. | AC-3 | e2e | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium --grep "DESIGN14-001 AC-3"` |
| TC-4 | The count of revocation-bound elements equals 0 after a documents.unshare answer carrying `UNAUTHORIZED`. | AC-4 | e2e | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium --grep "DESIGN14-001 AC-4"` |
| TC-5 | The success toast carries no `aria-hidden` attribute when it replaces a refusal toast. | AC-5 | e2e | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium --grep "DESIGN14-001 AC-5"` |

## READING LIST (canonical pattern first)

- packages/web/components/organisms/LibraryRow.tsx :120-136 — the snippet/date block and the URL readout slot the row sentence takes
- packages/web/components/ui/toast.tsx :16, 139-190 — the one toast manager, ToastIcon (success check-circle, error red octagon), the generic ToastList
- node_modules/@base-ui/react/toast/root/ToastRoot.mjs :412-420 — role and aria-hidden by priority
- node_modules/@base-ui/react/toast/viewport/ToastViewport.mjs :178-186, 214-228 — polite `Notifications` region; hidden `role="alert"` copy for high priority
- packages/web/components/molecules/ShareControl.tsx :59-76 — house pattern for toast.add with type and priority
- packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts — the signed-out refusal arrange (AC-4)
- packages/web/e2e/sprint-14/revocation-world.ts — E2E14-001's signIn, doc200State, ensureDoc200Private (import, never edit)

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/components/molecules/RevocationStatement.tsx (NEW)
- packages/web/components/organisms/LibraryRow.tsx (MODIFY)
- packages/web/components/organisms/LibraryRow.stories.tsx (MODIFY)
- packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts (NEW)

**WRITE-PROHIBITED**

- packages/web/components/library/** - the hook is BFF14-002's, LibraryData.tsx is LIB14-001's
- packages/web/components/screens/** - LibraryScreen.tsx is LIB14-001's
- packages/web/components/molecules/ShareStatePip.tsx, LibraryRowActions.tsx, ShareControl.tsx - pip stays empty; ruling MENU
- packages/web/components/ui/** - the Base UI toast stays generic
- packages/web/app/**, packages/web/server/**, packages/web/lib/**, packages/web/proxy.ts
- packages/web/playwright.config.ts, packages/web/e2e/sprint-14/revocation-world.ts - E2E14-001's
- packages/web/e2e/sprint-13/** - re-run unmodified
- packages/platform/**, .spec/e2e-policy/**

**SUPERSEDES:** `packages/web/components/organisms/LibraryRow.stories.tsx`

## CAPABILITY CHAIN

- **touches**: CAP-BFF-04
- **provide**: RevocationBound and the `[data-share-affordance="revocation-bound"]` hook (data-document-id, data-bound-seconds, data-variant)
- **provide**: announceUnshared(documentId, seconds)
- **provide**: announceUnshareRefused(documentId)
- **provide**: LibraryRow `withdrawnWithinSeconds` prop
- **consume**: documents.unshare `revocationSlaSeconds` via BFF14-002's calls
- **consume**: BFF14-002 `bounds` via LIB14-001's prop
- **consume**: the (app) layout's Toaster (app/(app)/layout.tsx:103)
- **consume**: E2E14-001 revocation-world helpers (spec only)
- **boundary_contract**: the UI states the bound as a fact: every statement renders only the number it is handed, never a literal
- **boundary_contract**: a statement exists only for a revocation the device confirmed; a refusal renders no revocation-bound hook
- **boundary_contract**: nothing renders inside `[data-share-affordance="pip"]`
- **boundary_contract**: `[data-share-affordance="revocation-bound"][data-variant]` is the flows' one read and timing target

## DESIGN / CODE PATTERN

**References**

- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md (motion table: share-state pip; shadcn toast row)
- .spec/prds/web-client/07-uc-share.md (UC-SHARE-03 AC-1, AC-2)
- SPRINT.md fusion rulings A, B, MENU; gate steps 12, 14, 16, 23, 24, 33

**Interaction notes**

- The row sentence takes the URL readout's slot (readout only when shared, sentence only when unshared), so the title never moves; it stays for the session, until a share of that row or a reload.
- The toast is the moment's announcement and the only statement in `/library?share=shared`, where the unshared row leaves on refetch.
- Success is priority low: a `dialog` announced by the polite `Notifications` region; the row sentence has no live role, so the bound is heard once. Refusal is priority high: Base UI announces a hidden `role="alert"` copy.
- One id, `unshare-<documentId>`, on both helpers: a repeat unshare updates one toast, and a successful retry turns the sticky refusal into the success in place.

**Pattern:** one module owns the words, the hook and the toast options; LibraryRow renders the row variant in the address slot

```tsx
// RevocationStatement.tsx
import { toast } from "@/components/ui/toast";

export function RevocationBound({ seconds, documentId, variant }: {
  seconds: number; documentId: string; variant: "row" | "announcement";
}) {
  return (
    <span
      className={variant === "row" ? "block text-muted-foreground text-ui-sm" : undefined}
      data-bound-seconds={seconds}
      data-document-id={documentId}
      data-share-affordance="revocation-bound"
      data-variant={variant}
    >
      {`The public link stops working within ${seconds} seconds.`}
      {variant === "announcement" ? " Sharing again later makes a new link; this one stays withdrawn." : null}
    </span>
  );
}

export function announceUnshared(documentId: string, seconds: number) {
  toast.add({
    id: `unshare-${documentId}`, type: "success", priority: "low", timeout: 10_000, title: "Unshared",
    description: <RevocationBound documentId={documentId} seconds={seconds} variant="announcement" />,
  });
}

export function announceUnshareRefused(documentId: string) {
  toast.add({
    id: `unshare-${documentId}`, type: "error", priority: "high", timeout: 0,
    title: "The link may still work",
    description: "Your holocron didn't confirm the unshare. Try again — repeating it is safe.",
  });
}

// LibraryRow.tsx, after the snippet URL readout:
// {!shared && withdrawnWithinSeconds !== undefined && documentId ? (
//   <RevocationBound documentId={documentId} seconds={withdrawnWithinSeconds} variant="row" />
// ) : null}
```

**Pattern source:** `packages/web/components/molecules/ShareControl.tsx:59-76; packages/web/components/organisms/LibraryRow.tsx:134-136`

**Anti-pattern:** A countdown or animated number; anything inside ShareStatePip; a plain-string toast description; a literal 60 in the module; toast.add from LibraryRow; a live role on the row sentence; `error.message` in the refusal; editing components/ui/toast.tsx; a bound on the Unshare menu item.

## AGENT INSTRUCTIONS (TDD Flow)

Wave A: with E2E14-001 landed, write the spec first and capture `DESIGN14-001 AC-1` RED (`0` revocation-bound elements) under `.tmp/DESIGN14-001/cycle-1/red/`. Then write the module, the LibraryRow prop and the story. Run lint, typecheck, boundaries, the purity grep and sprint 13's toggled-row-state flow; all must pass, because with no caller yet every row is unchanged. Hand off so BFF14-002 can import the module. After LIB14-001 merges, run the lane GREEN (`5 passed`) under `.tmp/DESIGN14-001/cycle-1/green/`; the review verdict waits for it. A GREEN failure in words, attributes, priority, id, timeout or placement is fixed here; a failure in wiring belongs to BFF14-002 or LIB14-001.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (before BFF14-002 and LIB14-001) | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium --grep "DESIGN14-001 AC-1"` | with E2E14-001 landed: fails with `0` revocation-bound elements after the documents.unshare response; captured under .tmp/DESIGN14-001/cycle-1/red/ |
| GREEN (only after LIB14-001 merges) | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium` | exit 0, `5 passed`; captured under .tmp/DESIGN14-001/cycle-1/green/ |
| governed surface policy | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` | exit 0 |
| module purity | `grep -nE "@trpc\|@tanstack\|useShareMutation\|useState\|useEffect\|server/\|\b60\b" packages/web/components/molecules/RevocationStatement.tsx` | prints nothing |
| sprint 13 pip regression (gate step 12) | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/toggled-row-state.spec.ts --project=chromium --grep "UC-SHARE-02/a-toggled-row-changes-state-immediately-and-warns-against-re-sharing"` | `1 passed` |
| world restored | `"$PG18/psql" "$DATABASE_URL" -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"` | exactly `f\|NULL` |
| lint + typecheck + boundaries (web) | `pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error components/molecules/RevocationStatement.tsx components/organisms/LibraryRow.tsx components/organisms/LibraryRow.stories.tsx e2e/sprint-14/design14-001-revocation-statement.spec.ts && pnpm --filter @holocron/web typecheck && pnpm --filter @holocron/web fallow:boundaries` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED (plus .tmp/DESIGN14-001/** evidence, see NOTES) |

## AGENT ASSIGNMENT

- planner `frontend-designer` / implementer `frontend-designer` / reviewer `nextjs-reviewer`
- Rationale: Visual presentation only (words, toast options, DOM hook, row slot) with no state or wiring: the Web design suite's lane, reviewed by nextjs-reviewer for the React/Next surface.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/DESIGN14-001/cycle-N/` (GREEN after LIB14-001 merges)
- Every verification gate above run and captured
- No stub, no mock, no skipped test, no fake success

## REVIEW CRITERIA

- Every AC proven against real services, with its negative control failing the stated way
- Literals byte-identical to rulings A and B and gate steps 16, 23, 24, 33
- No state, wiring or number literal in RevocationStatement.tsx; nothing inside the pip
- `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: — (GREEN run follows LIB14-001; see NOTES)
- Blocks: BFF14-002, LIB14-001, E2E14-002, E2E14-003, E2E14-004, EDGE14-001

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/REACT-RULES.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

WRITE_ALLOWED_ADDED: packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts — the consolidated write_allowed had no test file; the TASK-LOCAL PROOF rule requires one. It is a Playwright spec collected only under E2E_REVOCATION_GATED, governed by the operator-shell surface policy, proving the row sentence and both toasts render from the real component in the real product on the held R5 world. || WRITE-ALLOWED SCOPE: LibraryRow.tsx (MODIFY) gains only the optional `withdrawnWithinSeconds?: number` prop, rendered as the row sentence, with nothing inside the pip; LibraryRow.stories.tsx (MODIFY) gains only one `Withdrawn` story. || SUPERSEDES: packages/web/components/organisms/LibraryRow.stories.tsx — this task adds one `Withdrawn` story and leaves every existing story untouched. || PROOF_SEQUENCING (orchestrator action): the product renders this component only after BFF14-002 calls the helpers (wave B) and LIB14-001 passes the prop (wave C). depends_on stays [] as approved; adding BFF14-002 would be a cycle, because it imports this module. The code and the RED land in wave A. AC-2 and AC-4 can go GREEN after wave B, and AC-1, AC-3 and AC-5 after wave C. Hold this task's GREEN run and review verdict until LIB14-001 merges. || The spec imports E2E14-001's revocation-world.ts (also wave A), so capture the RED after that file lands. || ROUND-2 FOLD-IN: announceUnshared passes `priority: 'low'` explicitly. AC-5 proves it on the signed-out leg, and BFF14-002 test 2 proves it on the device-down leg. || REFUSAL VIA SIGN-OUT: this reuses BFF13-002 AC-4's real BetterAuth route and needs no external-origin hold. It is a second failure class (UNAUTHORIZED) beside BFF14-002's SERVICE_UNAVAILABLE, so it shows ruling B's fixed copy holds for any failure. There is no global 401 redirect, so the page stays on /library. || WRITE-ALLOWED FLAG: the `.tmp/DESIGN14-001/**` RED/GREEN evidence is not listed; I kept write_allowed exact and flag it (BFF13-002 precedent). Screenshots go to Playwright's test-results via testInfo.attach. || SERIAL: `test.describe.configure({ mode: 'serial' })`; AC-4 and AC-5 sign in again before restoring. TIMERS: Base UI pauses toasts while the viewport is hovered or focused, so the spec calls page.bringToFront() and parks the mouse before the 6000 and 12000 ms reads. || Exercised by gate steps 12, 14, 16, 23, 24 and 33, and the literals match them. tdd_mode red_first: DESIGN with TCs and real rendered behaviour. human_test_hook: unshare-states-60-seconds-on-row-and-toast

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "DESIGN14-001", "tdd_mode": "red_first", "verification_policy": {"requires_tests": true, "requires_red_evidence": true, "requires_seeded_evidence": true}, "fixtures": {"revocation_gate_world_held": {"description": "The R5 search world held by gate steps 1-8 on the private cluster 127.0.0.1:55414, database holocron_test_s14_gate, HOLO_DANGEROUS_ALLOW_PROD_DB=1; never holocron_nonprod", "seed_method": "cli", "records": ["`E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `e2e-web: seed gate passed in <seconds>s (documents=200 document_assets=6)`", "psql world counts print `200|26|174` and document 200 prints `f|NULL`"]}, "doc200_shared_through_the_row": {"description": "Signed in through the real /sign-in form; document 200 shared by its own row's `···` `Share` on unfiltered /library, never by a database write", "seed_method": "ui_flow", "records": ["`/library` renders `50` `[data-testid=\"library-row\"]` rows with document 200 first", "`psql -Atc \"select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'\"` prints `t|mcp-` followed by a uuid; the row shows a `[data-share-url]` readout beginning `https://docs.holocrnlib.com/d/mcp-`"]}, "doc200_shared_then_signed_out": {"description": "doc200_shared_through_the_row, then the session ended through the real BetterAuth route while /library stays rendered (BFF13-002 AC-4 precedent)", "seed_method": "public_api", "records": ["`page.request.post('/api/auth/sign-out')` answers `200`; the page stays on `/library` with document 200's pip reading `Shared`"]}}, "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN document 200 shared through its own row on unfiltered /library (`t|mcp-<uuid>`, `[data-share-url]` showing), with BFF14-002 and LIB14-001 landed WHEN the row's `···` menu `Unshare` is pressed once THEN within 1000 ms of the documents.unshare response the row holds exactly one `[data-share-affordance=\"revocation-bound\"][data-variant=\"row\"]` reading `The public link stops working within 60 seconds.` with `data-bound-seconds` equal to the answer's `revocationSlaSeconds` (60), at the readout's former left edge (within 0.5 px), with the row date's font-size and colour and no animation; the title x moved at most 0.5 px; the pip reads `Unshared` with no text; the page holds 1 row hook across 50 rows; psql `f|NULL`", "flow_ref": null, "test_file": "packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts", "test_function": "DESIGN14-001 AC-1", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium --grep \"DESIGN14-001 AC-1\"", "test_tier": "e2e", "verification_service": "real chromium, held built Worker :8788, real device origin :14112, R5 world on 127.0.0.1:55414/holocron_test_s14_gate, real Base UI Toaster, read-only psql", "unit_test_justified": null, "surface_policy": ".spec/e2e-policy/operator-shell-surface.json", "scenario": {"primary": true, "tier": "visible", "test_tier": "e2e", "verification_service": "real chromium, held built Worker :8788, real device origin :14112, R5 world on 127.0.0.1:55414/holocron_test_s14_gate, real Base UI Toaster, read-only psql", "topology": "single-node", "negative_control": {"would_fail_if": ["LibraryRow omits the sentence, so `0` row hooks appear (the d12eeddb9 signature)", "the sentence is a static label on every unshared row, so `50` row hooks show instead of `1`", "the sentence renders inside the pip or animates, so the pip text is non-empty or animation-name is not `none`"]}, "evidence": {"artifact_type": "screenshot", "required_capture": true}, "cases": [{"start_ref": "doc200_shared_through_the_row", "action": {"actor": "user", "steps": ["`ensureDoc200Private(page)`, sign in, `page.goto('/library')` at 1440x1000, share document 200 from its row; record the `[data-share-url]` box, the title x and the date span's computed font-size and colour", "press `Unshare` once; read `revocationSlaSeconds` from the documents.unshare response (page.waitForResponse)", "within 1000 ms read the row hook, the pip, the page-wide row-hook count, the title x and psql; screenshot; `finally`: `ensureDoc200Private(page)`"]}, "end_state": {"must_observe": ["exactly `1` `[data-share-affordance=\"revocation-bound\"][data-variant=\"row\"]` in document 200's row, text `The public link stops working within 60 seconds.`, `data-bound-seconds` `60` equal to the answer", "left edge within `0.5` px of the old readout; font-size and colour equal the date span's; animation-name `none`", "title x moved at most `0.5` px; pip aria-label `Unshared` with empty text; `1` row hook across `50` rows", "psql prints `f|NULL`"], "must_not_observe": ["`0` revocation-bound elements after the response (the start signature)", "a revocation-bound element inside `[data-share-affordance=\"pip\"]`", "more than `1` row hook on the page"]}}]}, "maps_to_ac": null}, {"id": "AC-2", "type": "acceptance_criterion", "primary": false, "description": "GIVEN document 200 shared through its own row on unfiltered /library, the mouse parked away from the toast viewport, with BFF14-002 landed WHEN the row's `Unshare` is pressed once THEN exactly one `[data-slot=\"toast\"]` shows `data-type=\"success\"`, title `Unshared`, and one `[data-share-affordance=\"revocation-bound\"][data-variant=\"announcement\"]` with `data-bound-seconds` 60 reading `The public link stops working within 60 seconds. Sharing again later makes a new link; this one stays withdrawn.`; its root has role `dialog` and no `aria-hidden`, inside the polite `Notifications` region; no `[role=\"alert\"]` copy exists; it is present at 6000 ms and gone at 12000 ms", "flow_ref": null, "test_file": "packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts", "test_function": "DESIGN14-001 AC-2", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium --grep \"DESIGN14-001 AC-2\"", "test_tier": "e2e", "verification_service": "real chromium, held built Worker :8788, real device origin :14112, R5 world on 127.0.0.1:55414/holocron_test_s14_gate, real Base UI Toaster, read-only psql", "unit_test_justified": null, "surface_policy": ".spec/e2e-policy/operator-shell-surface.json", "scenario": {"primary": false, "tier": "visible", "test_tier": "e2e", "verification_service": "real chromium, held built Worker :8788, real device origin :14112, R5 world on 127.0.0.1:55414/holocron_test_s14_gate, real Base UI Toaster, read-only psql", "topology": "single-node", "negative_control": {"would_fail_if": ["announceUnshared is a no-op, so `0` toasts appear after the unshare", "the description is a plain string, so `0` announcement hooks exist", "priority is `high`, or the timeout is static at 5000 ms or `0`, so the role is `alertdialog` or the 6000/12000 ms reads fail"]}, "evidence": {"artifact_type": "screenshot", "required_capture": true}, "cases": [{"start_ref": "doc200_shared_through_the_row", "action": {"actor": "user", "steps": ["`ensureDoc200Private(page)`, sign in, `page.goto('/library')`, share document 200 from its row", "`page.bringToFront()`, park the mouse top-left, press `Unshare`; read the answer's `revocationSlaSeconds`", "read the toast (count, type, title, role, aria-hidden, hook, viewport aria-live) and any `[role=\"alert\"]` copies; re-read at 6000 and 12000 ms; `finally`: `ensureDoc200Private(page)`"]}, "end_state": {"must_observe": ["exactly `1` `[data-slot=\"toast\"]`, `data-type=\"success\"`, title `Unshared`", "exactly `1` `[data-share-affordance=\"revocation-bound\"][data-variant=\"announcement\"]`, `data-bound-seconds` `60`, text `The public link stops working within 60 seconds. Sharing again later makes a new link; this one stays withdrawn.`", "root role `dialog`, no `aria-hidden`, inside `aria-live=\"polite\"` `Notifications`; present at `6000` ms, absent at `12000` ms"], "must_not_observe": ["`0` toasts after the response (the start signature)", "root role `alertdialog`, or any `[role=\"alert\"]` containing `The public link stops working`"]}}]}, "maps_to_ac": null}, {"id": "AC-3", "type": "acceptance_criterion", "primary": false, "description": "GIVEN AC-1's end state: document 200 unshared, one row sentence and one `Unshared` toast showing WHEN within the toast's 10 s life the row is shared again and unshared again, then the page is reloaded THEN after the re-share the row has 0 row hooks and a new `https://docs.holocrnlib.com/d/mcp-<uuid>` readout (token differs, equals psql); after the second unshare it has exactly 1 row hook and the viewport exactly 1 toast; after `page.reload()` the pip reads `Unshared` and the page has 0 row hooks; psql `f|NULL` and `26|174`", "flow_ref": null, "test_file": "packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts", "test_function": "DESIGN14-001 AC-3", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium --grep \"DESIGN14-001 AC-3\"", "test_tier": "e2e", "verification_service": "real chromium, held built Worker :8788, real device origin :14112, R5 world on 127.0.0.1:55414/holocron_test_s14_gate, real Base UI Toaster, read-only psql", "unit_test_justified": null, "surface_policy": ".spec/e2e-policy/operator-shell-surface.json", "scenario": {"primary": false, "tier": "visible", "test_tier": "e2e", "verification_service": "real chromium, held built Worker :8788, real device origin :14112, R5 world on 127.0.0.1:55414/holocron_test_s14_gate, real Base UI Toaster, read-only psql", "topology": "single-node", "negative_control": {"would_fail_if": ["the sentence is a static label, so it survives `page.reload()` and shows on `50` rows", "each announcement uses a fresh id, so `2` toasts stack after the second unshare", "the sentence ignores share state, so it stays beside the new `[data-share-url]`"]}, "evidence": {"artifact_type": "event_log", "required_capture": true}, "cases": [{"start_ref": "doc200_shared_through_the_row", "action": {"actor": "user", "steps": ["as AC-1 up to the first `Unshare`; record token T1; t0 = first sight of the toast", "within 10000 ms of t0: `Share` (token T2), then `Unshare`; read row hooks and toast count after each, failing with the elapsed ms if 10000 ms passes", "`page.reload()`; read the pip, the row-hook count and psql; `finally`: `ensureDoc200Private(page)`"]}, "end_state": {"must_observe": ["after the re-share: `0` row hooks and a `https://docs.holocrnlib.com/d/mcp-` readout whose token T2 differs from T1", "after the second unshare: exactly `1` row hook (`data-bound-seconds` `60`) and exactly `1` `[data-slot=\"toast\"]`", "after reload: pip `Unshared`, `0` row hooks; psql `f|NULL` and `26|174`"], "must_not_observe": ["`0` row hooks right after the second unshare answered", "`2` row hooks or `2` toasts after the second unshare"]}}]}, "maps_to_ac": null}, {"id": "AC-4", "type": "acceptance_criterion", "primary": false, "description": "GIVEN document 200 shared through its row (token T), then the session ended with `page.request.post('/api/auth/sign-out')` (200) while /library stays rendered, with BFF14-002 landed WHEN the row's `Unshare` is pressed once THEN the answer carries tRPC code `UNAUTHORIZED`; exactly one toast shows `data-type=\"error\"`, role `alertdialog`, title `The link may still work`, description `Your holocron didn't confirm the unshare. Try again — repeating it is safe.`, echoed in a visually hidden `[role=\"alert\"]`; 0 revocation-bound elements exist and no toast text matches /\\d+\\s*seconds/; it is still present at 12000 ms; the pip reads `Shared`; psql still `t|` T", "flow_ref": null, "test_file": "packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts", "test_function": "DESIGN14-001 AC-4", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium --grep \"DESIGN14-001 AC-4\"", "test_tier": "e2e", "verification_service": "real chromium, held built Worker :8788, real device origin :14112, R5 world on 127.0.0.1:55414/holocron_test_s14_gate, real Base UI Toaster, read-only psql", "unit_test_justified": null, "surface_policy": ".spec/e2e-policy/operator-shell-surface.json", "scenario": {"primary": false, "tier": "visible", "test_tier": "e2e", "verification_service": "real chromium, held built Worker :8788, real device origin :14112, R5 world on 127.0.0.1:55414/holocron_test_s14_gate, real Base UI Toaster, read-only psql", "topology": "single-node", "negative_control": {"would_fail_if": ["announceUnshareRefused is a no-op, so `0` toasts appear and the operator is told nothing (the d12eeddb9 behaviour)", "the refusal interpolates `error.message` or a bound, so its text contains `UNAUTHORIZED` or `seconds`", "the refusal is static at a non-zero timeout or priority `low`, so it is gone at `12000` ms or has no `[role=\"alert\"]` copy"]}, "evidence": {"artifact_type": "screenshot", "required_capture": true}, "cases": [{"start_ref": "doc200_shared_then_signed_out", "action": {"actor": "user", "steps": ["`ensureDoc200Private(page)`, sign in, `page.goto('/library')`, share document 200 (token T); `page.request.post('/api/auth/sign-out')` answers `200`", "press `Unshare` once; read the tRPC error code from the response body, not the HTTP status", "read the toast, the `[role=\"alert\"]` copy, the hook count, the pip and psql; re-read at 12000 ms; `finally`: sign in again, `ensureDoc200Private(page)`"]}, "end_state": {"must_observe": ["tRPC error code `UNAUTHORIZED`", "exactly `1` `[data-slot=\"toast\"]`: `data-type=\"error\"`, role `alertdialog`, title `The link may still work`, description `Your holocron didn't confirm the unshare. Try again — repeating it is safe.`", "a `[role=\"alert\"]` containing `The link may still work`; the toast present at `12000` ms", "pip `Shared` with `Public`; psql `t|` followed by token T"], "must_not_observe": ["`0` toasts after the refused answer (the d12eeddb9 silence)", "any revocation-bound element, or toast text matching `/\\d+\\s*seconds/`"]}}]}, "maps_to_ac": null}, {"id": "AC-5", "type": "acceptance_criterion", "primary": false, "description": "GIVEN AC-4's refusal toast on page one, document 200 at `t|` T WHEN a second tab of the same context signs in through the real /sign-in form and closes, and page one, never reloaded, presses `Unshare` again THEN exactly one toast remains: `data-type=\"success\"`, title `Unshared`, role `dialog`, no `aria-hidden`; 0 `[role=\"alert\"]` elements contain `The public link stops working`; exactly 1 announcement hook and 1 row hook carry `data-bound-seconds` 60; the toast is gone 12000 ms later; psql `f|NULL`", "flow_ref": null, "test_file": "packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts", "test_function": "DESIGN14-001 AC-5", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium --grep \"DESIGN14-001 AC-5\"", "test_tier": "e2e", "verification_service": "real chromium, held built Worker :8788, real device origin :14112, R5 world on 127.0.0.1:55414/holocron_test_s14_gate, real Base UI Toaster, read-only psql", "unit_test_justified": null, "surface_policy": ".spec/e2e-policy/operator-shell-surface.json", "scenario": {"primary": false, "tier": "visible", "test_tier": "e2e", "verification_service": "real chromium, held built Worker :8788, real device origin :14112, R5 world on 127.0.0.1:55414/holocron_test_s14_gate, real Base UI Toaster, read-only psql", "topology": "single-node", "negative_control": {"would_fail_if": ["announceUnshared omits `priority: 'low'`, so the merged success reads `alertdialog` with `aria-hidden=\"true\"` and a hidden alert copy (`2` announcement hooks)", "the helpers use different ids, so `2` toasts show", "the refusal's static `timeout: 0` survives the merge, so the toast is present at `12000` ms"]}, "evidence": {"artifact_type": "screenshot", "required_capture": true}, "cases": [{"start_ref": "doc200_shared_then_signed_out", "action": {"actor": "user", "steps": ["as AC-4 up to the refusal toast on page one", "open a second tab, sign in through the real /sign-in form, close it; page one is never reloaded", "press `Unshare` on page one; read the toast, `[role=\"alert\"]` copies, both hooks and psql; re-read at 12000 ms; `finally`: `ensureDoc200Private(page)`"]}, "end_state": {"must_observe": ["exactly `1` `[data-slot=\"toast\"]`: `data-type=\"success\"`, title `Unshared`, role `dialog`, no `aria-hidden`", "exactly `1` announcement hook and `1` row hook, each `data-bound-seconds` `60`", "the toast absent at `12000` ms; psql `f|NULL`"], "must_not_observe": ["`2` toasts, or role `alertdialog` on the success", "`0` announcement hooks after the retry answered"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "The count of row-variant revocation-bound elements in document 200's row equals 1 within 1000 ms after the documents.unshare response.", "maps_to_ac": "AC-1", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium --grep \"DESIGN14-001 AC-1\""}, {"id": "TC-2", "type": "test_criterion", "description": "The success toast's root role equals `dialog` when a row unshare settles.", "maps_to_ac": "AC-2", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium --grep \"DESIGN14-001 AC-2\""}, {"id": "TC-3", "type": "test_criterion", "description": "The count of `[data-slot=\"toast\"]` elements equals 1 after a second unshare inside the first toast's lifetime.", "maps_to_ac": "AC-3", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium --grep \"DESIGN14-001 AC-3\""}, {"id": "TC-4", "type": "test_criterion", "description": "The count of revocation-bound elements equals 0 after a documents.unshare answer carrying `UNAUTHORIZED`.", "maps_to_ac": "AC-4", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium --grep \"DESIGN14-001 AC-4\""}, {"id": "TC-5", "type": "test_criterion", "description": "The success toast carries no `aria-hidden` attribute when it replaces a refusal toast.", "maps_to_ac": "AC-5", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium --grep \"DESIGN14-001 AC-5\""}]}
-->
