# DESIGN14-001 — The unshare statement has one presentational source: the row sentence, the announcement toast and the refusal toast

> Sprint: [`sprint-14-revocation-is-one-click-and-a-stated-bound`](./SPRINT.md) · Sequence: 14 · Wave: A
> AGENT: planner=frontend-designer | implementer=frontend-designer | reviewer=frontend-designer
> POINTS: 2 · TYPE: DESIGN · PRIORITY: P0
> Status: ⬜ Pending
> PROPOSED-BY: frontend-designer · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=frontend-designer | implementer=frontend-designer | reviewer=frontend-designer

Proposed By: frontend-designer

## BACKGROUND

**Problem.** At d12eeddb9 a row unshare tells the operator nothing (no bound, no confirmation), and a refused unshare is silent. Rulings A and B fixed the surfaces and words; nothing renders them.

**Why it matters.** The reworded gate requires the operator to be told at that moment that the link stops working within 60 seconds (UC-SHARE-03 AC-2). An unseen refusal is the worst outcome in this UC.

**Current.** RevocationStatement.tsx does not exist. LibraryRow.tsx:120-136 fills the URL readout slot only for a shared row. toast.tsx:16 holds the one Base UI manager; the Toaster is mounted at app/(app)/layout.tsx:103. In Base UI 1.7.0, a same-id `add()` merges into the previous toast, a `high` toast is an `alertdialog`, `aria-hidden` while unfocused, with a hidden `role="alert"` copy, and a `low` toast is a `dialog` in the polite region (ToastRoot.mjs:412-420, ToastViewport.mjs:178-228).

**Desired.** One module with three exports, one LibraryRow prop, one `Withdrawn` story, a real-component Storybook proof, and the retained gated application spec.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: keep RevocationStatement.tsx presentation-only: it imports `toast` from `@/components/ui/toast` and nothing that holds state or data (no tRPC, TanStack Query, useShareMutation, hooks or server modules).
- MUST: render every statement through `RevocationBound`, the ONE source of the hook `[data-share-affordance="revocation-bound"]` with `data-document-id`, `data-bound-seconds` and `data-variant` (`row` | `announcement`); the number is only the `seconds` the caller passes (the answer's `revocationSlaSeconds`).
- MUST: pass `priority: 'low'` explicitly in `announceUnshared`: Base UI's same-id `add()` merges `{...prevToast, ...updates}`, so a refusal's `high` would otherwise survive and render the success as `alertdialog` + `aria-hidden` (round-2 finding).
- NEVER: render inside `ShareStatePip` / `[data-share-affordance="pip"]` (sprint 13 toggled-row-state.spec.ts:497-508 pins it empty on an unshared row).
- NEVER: animate or count down: no transition, keyframes, timer or changing number (07-ui-infrastructure.md: stated in text, not animated).
- NEVER: put a number, `seconds` or `error.message` in the refusal (ruling B), and never add a bound to the `Unshare` menu item (ruling MENU).
- STRICTLY: these literals: row `The public link stops working within {n} seconds.`; announcement title `Unshared`, text `The public link stops working within {n} seconds. Sharing again later makes a new link; this one stays withdrawn.`, id `unshare-<documentId>`, type `success`, priority `low`, timeout `10_000`; refusal title `The link may still work`, description `Your holocron didn't confirm the unshare. Try again — repeating it is safe.`, type `error`, priority `high`, timeout `0`, same id.
- STRICTLY: the retained full-application spec uses only the real /sign-in form, the row menu and the real sign-out route, observes with page.waitForResponse and locators, reads psql SELECT-only, and never uses page.route, context.route, addInitScript, addCookies, storageState paths, INSERT or test.skip; document 200 only, serial, `ensureDoc200Private(page)` first and in every finally.

## SPECIFICATION

**Objective:** Give the unshare statement one presentational source (`RevocationBound` plus two toast helpers in `RevocationStatement.tsx`, and LibraryRow's `withdrawnWithinSeconds` slot) so the row sentence, the `Unshared` announcement and the refusal toast read the ruled words, carry one DOM hook, and never touch the pip.

**Component success state:** All five real Chromium component cases pass before Design land. This does not establish application behavior.

**Retained application success state (required before Library land):** With BFF14-002 landed and the Library wiring present on the LIB14-001 candidate, one Unshare of document 200 on /library leaves one row sentence `The public link stops working within 60 seconds.` (data-bound-seconds 60, in the address slot, unanimated, title unmoved, pip empty) and one polite `Unshared` toast that leaves after 10 s. A signed-out Unshare shows one sticky `The link may still work` toast, no hook, and psql `t|mcp-<uuid>`. A retry after signing back in replaces it in place with a polite success. The world ends `f|NULL`, `26|174`.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **revocation_gate_world_held** (cli): The R5 search world held by gate steps 1-8 on the private cluster 127.0.0.1:55414, database holocron_test_s14_gate, HOLO_DANGEROUS_ALLOW_PROD_DB=1; never holocron_nonprod
  - `E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `e2e-web: seed gate passed in <seconds>s (documents=200 document_assets=6)`
  - psql world counts print `200|26|174` and document 200 prints `f|NULL`
- **doc200_shared_through_the_row** (ui_flow): Signed in through the real /sign-in form; document 200 shared by its own row's `···` `Share` on unfiltered /library, never by a database write
  - `/library` renders `50` `[data-testid="library-row"]` rows with document 200 first
  - `psql -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"` prints `t|mcp-` followed by a uuid; the row shows a `[data-share-url]` readout beginning `https://docs.holocrnlib.com/d/mcp-`
- **doc200_shared_then_signed_out** (public_api): doc200_shared_through_the_row, then the session ended through the real BetterAuth route while /library stays rendered (BFF13-002 AC-4 precedent)
  - `page.request.post('/api/auth/sign-out')` answers `200`; the page stays on `/library` with document 200's pip reading `Shared`

## ACCEPTANCE CRITERIA (component proof before Design land)

The IDs and `e2e` tier remain unchanged. These visible Design criteria now prove the component boundary. The complete original application criteria are retained below and must pass on Library's candidate before Library lands.

### AC-1 — component boundary

GIVEN the actual LibraryRow renders its shared address in candidate-owned Storybook WHEN the component control passes withdrawnWithinSeconds=37 and shared=false THEN exactly one row statement says The public link stops working within 37 seconds., with matching document and bound attributes, address left edge and title x unchanged within 0.5 px, date typography, no animation or transition, and an empty Unshared pip outside the statement.

- Tier: `e2e`; scenario tier: `visible`.
- Verification service: real Chromium against candidate-owned Storybook on 127.0.0.1:6014, actual LibraryRow, RevocationStatement exports and Base UI Toaster; real wall-clock timers; component boundary only.
- Verify: `node scripts/sc-sprint14-check.mjs s14v3-design-001 -- node packages/web/scripts/verify-revocation-components.mjs` (executes all five component cases).
- Evidence: `.tmp/DESIGN14-001/component-proof/AC-1.png` and `result.json`.

### AC-2 — component boundary

GIVEN the actual Base UI Toaster is mounted WHEN the control invokes the actual announceUnshared(documentId, 37) export THEN one success toast says Unshared and the exact announcement sentence, carries the announcement hook and bound 37, has dialog role in the polite region without aria-hidden or an alert copy, remains at 6000 ms and is absent at 12000 ms on real wall-clock time.

- Tier: `e2e`; scenario tier: `visible`.
- Verification service: real Chromium against candidate-owned Storybook on 127.0.0.1:6014, actual LibraryRow, RevocationStatement exports and Base UI Toaster; real wall-clock timers; component boundary only.
- Verify: `node scripts/sc-sprint14-check.mjs s14v3-design-001 -- node packages/web/scripts/verify-revocation-components.mjs` (executes all five component cases).
- Evidence: `.tmp/DESIGN14-001/component-proof/AC-2.png` and `result.json`.

### AC-3 — component boundary

GIVEN one actual success toast exists WHEN announceUnshared is repeated for the same document with 83 seconds THEN exactly one toast and one row sentence show 83; rendering the actual row shared removes its bound and shows the address; rendering fresh private props removes the bound and leaves the pip empty. This proves component prop behavior, not persisted session or token behavior.

- Tier: `e2e`; scenario tier: `visible`.
- Verification service: real Chromium against candidate-owned Storybook on 127.0.0.1:6014, actual LibraryRow, RevocationStatement exports and Base UI Toaster; real wall-clock timers; component boundary only.
- Verify: `node scripts/sc-sprint14-check.mjs s14v3-design-001 -- node packages/web/scripts/verify-revocation-components.mjs` (executes all five component cases).
- Evidence: `.tmp/DESIGN14-001/component-proof/AC-3.png` and `result.json`.

### AC-4 — component boundary

GIVEN the actual Base UI Toaster and shared LibraryRow WHEN the control invokes the actual announceUnshareRefused(documentId) export THEN one error alertdialog says The link may still work and the exact fixed refusal description, has an alert copy, has no bound or number, remains after 12000 ms, and leaves the Shared row unchanged. Authentication rejection remains an application proof.

- Tier: `e2e`; scenario tier: `visible`.
- Verification service: real Chromium against candidate-owned Storybook on 127.0.0.1:6014, actual LibraryRow, RevocationStatement exports and Base UI Toaster; real wall-clock timers; component boundary only.
- Verify: `node scripts/sc-sprint14-check.mjs s14v3-design-001 -- node packages/web/scripts/verify-revocation-components.mjs` (executes all five component cases).
- Evidence: `.tmp/DESIGN14-001/component-proof/AC-4.png` and `result.json`.

### AC-5 — component boundary

GIVEN the sticky actual refusal toast WHEN announceUnshared(documentId, 37) is invoked THEN the same DOM toast is replaced with one success dialog using exact announcement wording and bound 37, no aria-hidden or alert copy, and a restarted real timeout that remains at 6000 ms and removes it by 12000 ms.

- Tier: `e2e`; scenario tier: `visible`.
- Verification service: real Chromium against candidate-owned Storybook on 127.0.0.1:6014, actual LibraryRow, RevocationStatement exports and Base UI Toaster; real wall-clock timers; component boundary only.
- Verify: `node scripts/sc-sprint14-check.mjs s14v3-design-001 -- node packages/web/scripts/verify-revocation-components.mjs` (executes all five component cases).
- Evidence: `.tmp/DESIGN14-001/component-proof/AC-5.png` and `result.json`.

## TEST CRITERIA

- **TC-1** (maps to AC-1): Component AC-1 is proven by the actual exports in real Chromium; full application AC-1 remains mandatory on Library candidate. Verify: `node scripts/sc-sprint14-check.mjs s14v3-design-001 -- node packages/web/scripts/verify-revocation-components.mjs`.
- **TC-2** (maps to AC-2): Component AC-2 is proven by the actual exports in real Chromium; full application AC-2 remains mandatory on Library candidate. Verify: `node scripts/sc-sprint14-check.mjs s14v3-design-001 -- node packages/web/scripts/verify-revocation-components.mjs`.
- **TC-3** (maps to AC-3): Component AC-3 is proven by the actual exports in real Chromium; full application AC-3 remains mandatory on Library candidate. Verify: `node scripts/sc-sprint14-check.mjs s14v3-design-001 -- node packages/web/scripts/verify-revocation-components.mjs`.
- **TC-4** (maps to AC-4): Component AC-4 is proven by the actual exports in real Chromium; full application AC-4 remains mandatory on Library candidate. Verify: `node scripts/sc-sprint14-check.mjs s14v3-design-001 -- node packages/web/scripts/verify-revocation-components.mjs`.
- **TC-5** (maps to AC-5): Component AC-5 is proven by the actual exports in real Chromium; full application AC-5 remains mandatory on Library candidate. Verify: `node scripts/sc-sprint14-check.mjs s14v3-design-001 -- node packages/web/scripts/verify-revocation-components.mjs`.

## RETAINED FULL-APPLICATION PROOF (Library candidate gate)

The following original five cases and their real sign-in, mutation, database and cleanup obligations remain required. They are not Design pre-land dependencies and are never satisfied by component evidence. Run all five under the owned verification wrapper on Library's candidate before Library can land; never wait for Library to merge.

### Original full-application acceptance criteria

#### Retained application AC-1 — one row unshare leaves one row sentence with the answer's number in the address slot, outside the pip, unanimated

**GIVEN** document 200 shared through its own row on unfiltered /library (`t|mcp-<uuid>`, `[data-share-url]` showing), with BFF14-002 landed and the Library wiring present on the LIB14-001 candidate  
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

#### Retained application AC-2 — the settled unshare announces the same number in one polite `Unshared` toast that leaves after 10 s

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

#### Retained application AC-3 — the row sentence follows share state and is session state, and a repeat announcement updates the one toast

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

#### Retained application AC-4 — a refused unshare shows one sticky assertive `The link may still work` toast, no bound, row unchanged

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

#### Retained application AC-5 — a retry after the refusal replaces it in place with a polite success that leaves after 10 s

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

### Original full-application test criteria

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
- packages/web/components/molecules/RevocationStatement.stories.tsx (NEW)
- packages/web/scripts/verify-revocation-components.mjs (NEW)
- .tmp/DESIGN14-001/** (NEW)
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

## AGENT INSTRUCTIONS (recovery proof split)

Reuse the retained Design contribution only through a fresh assigned contributor. Inspect its source provenance; no historical clone is edited and no handoff is manufactured. Add the component Storybook story and runner from the reviewed recovery patch. Capture real Chromium evidence before Design lands. Use the existing LibraryRow, token styles and Base UI Toaster; call the actual helpers with 37 and 83 to detect hardcoded bounds. Do not fake network responses, clocks, or toast functions.

The new story contains presentation controls calling actual exports and Toaster; the new runner owns Storybook and Chromium lifecycle. The component proof owns a new Storybook process on port 6014 and refuses an occupied port. Run `node scripts/sc-sprint14-check.mjs s14v3-design-001 -- node packages/web/scripts/verify-revocation-components.mjs` from the candidate checkout; it must exercise five cases and preserve real exits. Capture RED for a discriminating component failure before GREEN. The retained application lane remains unchanged and required on Library's candidate. Design component GREEN permits Design review and land without Library application wiring. Report it as component verification only.

Invoke mounted `check`, capture its exit and evidence before formatting logs, commit the scoped contribution, then submit the mounted strict handoff. Only the driver lands the candidate.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| Component proof before Design land | `node scripts/sc-sprint14-check.mjs s14v3-design-001 -- node packages/web/scripts/verify-revocation-components.mjs` | 5 passed, real Chromium screenshots, real timers, owned Storybook cleanup |
| Web typecheck | `corepack pnpm@9.15.4 --filter @holocron/web typecheck` | exit 0 |
| Web lint | `corepack pnpm@9.15.4 --filter @holocron/web lint` | exit 0 |
| Web boundaries | `corepack pnpm@9.15.4 --filter @holocron/web fallow:boundaries` | exit 0 |
| Full application proof before Library land | `node scripts/sc-sprint14-check.mjs s14v3-lib-001 -- corepack pnpm@9.15.4 --filter @holocron/web exec playwright test e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium` | 5 passed on Library candidate, real auth/mutations/database, independent final restoration query |

The full application wrapper checks the exact gate fixture (200 documents, 26 public, 174 private; document 200 f|NULL), owns candidate Worker/origin, restores state after every case and finally, and independently reads the database even after a restoration failure. A component result cannot satisfy these obligations. No contributor proof ticks an operator gate.

## AGENT ASSIGNMENT

- planner `frontend-designer` / implementer `frontend-designer` / reviewer `frontend-designer`
- Rationale: Visual presentation only (words, toast options, DOM hook, row slot) with no state or wiring: the Web design suite's lane, reviewed by frontend-designer for the component presentation boundary. Library and application review remain nextjs-reviewer-owned.

## EVIDENCE GATES

- Component RED/GREEN evidence before Design land; retained application GREEN on Library candidate before Library land
- Every verification gate above run and captured
- No stub, no mock, no skipped test, no fake success

## REVIEW CRITERIA

- Every visible Design AC proven against real components in Chromium; review exact words, prop changes, real timers and same-id replacement. Require the retained five-case application lane on Library candidate before Library land.
- Literals byte-identical to rulings A and B and gate steps 16, 23, 24, 33
- No state, wiring or number literal in RevocationStatement.tsx; nothing inside the pip
- `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: — (component GREEN before Design land; application GREEN on Library candidate before Library land)
- Blocks: BFF14-002, LIB14-001, E2E14-002, E2E14-003, E2E14-004, EDGE14-001

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/REACT-RULES.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

RECOVERY DECISION 2026-10-10 supersedes the previous proof sequencing deadlock. Design lands only after real component proof; Library lands only after its own four-case application lane and Design's retained five-case application lane pass on the same candidate. Preserve all original IDs, tiers and hidden requirements. Preserve the exact application scenarios above, including real sign-in/sign-out, token mutation, database reads and cleanup. Human testing remains operator-owned. Component controls exercise actual component exports and state props; they make no claim about authentication, token minting, application wiring, or database state.

Design owns the new component story/runner and presentation repairs. Existing application specialists retain their task scopes; a wiring failure is returned to its assigned task. Library executes the retained Design lane read-only and does not gain permission to change Design production modules.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "DESIGN14-001", "tdd_mode": "red_first", "verification_policy": {"requires_tests": true, "requires_red_evidence": true, "requires_seeded_evidence": true}, "fixtures": {"revocation_gate_world_held": {"description": "The R5 search world held by gate steps 1-8 on the private cluster 127.0.0.1:55414, database holocron_test_s14_gate, HOLO_DANGEROUS_ALLOW_PROD_DB=1; never holocron_nonprod", "seed_method": "cli", "records": ["`E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `e2e-web: seed gate passed in <seconds>s (documents=200 document_assets=6)`", "psql world counts print `200|26|174` and document 200 prints `f|NULL`"]}, "doc200_shared_through_the_row": {"description": "Signed in through the real /sign-in form; document 200 shared by its own row's `···` `Share` on unfiltered /library, never by a database write", "seed_method": "ui_flow", "records": ["`/library` renders `50` `[data-testid=\"library-row\"]` rows with document 200 first", "`psql -Atc \"select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'\"` prints `t|mcp-` followed by a uuid; the row shows a `[data-share-url]` readout beginning `https://docs.holocrnlib.com/d/mcp-`"]}, "doc200_shared_then_signed_out": {"description": "doc200_shared_through_the_row, then the session ended through the real BetterAuth route while /library stays rendered (BFF13-002 AC-4 precedent)", "seed_method": "public_api", "records": ["`page.request.post('/api/auth/sign-out')` answers `200`; the page stays on `/library` with document 200's pip reading `Shared`"]}, "real_component_story": {"description": "Candidate-owned existing Storybook surface with real components, shared Base UI manager and real timers; no origin, auth, or database substitution", "seed_method": "ui_flow", "records": ["component-boundary story; varied bounds 37 and 83; no network mocking or fake timers"]}}, "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN the actual LibraryRow renders its shared address in candidate-owned Storybook WHEN the component control passes withdrawnWithinSeconds=37 and shared=false THEN exactly one row statement says The public link stops working within 37 seconds., with matching document and bound attributes, address left edge and title x unchanged within 0.5 px, date typography, no animation or transition, and an empty Unshared pip outside the statement.", "flow_ref": null, "test_file": "packages/web/scripts/verify-revocation-components.mjs", "test_function": "DESIGN14-001 component AC-1", "verify": "node scripts/sc-sprint14-check.mjs s14v3-design-001 -- node packages/web/scripts/verify-revocation-components.mjs", "test_tier": "e2e", "verification_service": "real Chromium against candidate-owned Storybook on 127.0.0.1:6014, actual LibraryRow, RevocationStatement exports and Base UI Toaster; real wall-clock timers; component boundary only", "unit_test_justified": null, "surface_policy": null, "scenario": {"primary": true, "tier": "visible", "test_tier": "e2e", "verification_service": "real Chromium against candidate-owned Storybook on 127.0.0.1:6014, actual LibraryRow, RevocationStatement exports and Base UI Toaster; real wall-clock timers; component boundary only", "topology": "single-node", "negative_control": {"would_fail_if": ["LibraryRow omits or misplaces the statement, changes the pip, or hardcodes a bound"]}, "evidence": {"artifact_type": "screenshot", "required_capture": true}, "cases": [{"start_ref": "real_component_story", "action": {"actor": "user", "steps": ["GIVEN the actual LibraryRow renders its shared address in candidate-owned Storybook WHEN the component control passes withdrawnWithinSeconds=37 and shared=false THEN exactly one row statement says The public link stops working within 37 seconds., with matching document and bound attributes, address left edge and title x unchanged within 0.5 px, date typography, no animation or transition, and an empty Unshared pip outside the statement."]}, "end_state": {"must_observe": ["exactly one row statement says The public link stops working within 37 seconds., with matching document and bound attributes, address left edge and title x unchanged within 0.5 px, date typography, no animation or transition, and an empty Unshared pip outside the statement."], "must_not_observe": ["A substituted helper, fake timer, network interception, or a full-application verification claim"]}}]}, "maps_to_ac": null}, {"id": "AC-2", "type": "acceptance_criterion", "primary": false, "description": "GIVEN the actual Base UI Toaster is mounted WHEN the control invokes the actual announceUnshared(documentId, 37) export THEN one success toast says Unshared and the exact announcement sentence, carries the announcement hook and bound 37, has dialog role in the polite region without aria-hidden or an alert copy, remains at 6000 ms and is absent at 12000 ms on real wall-clock time.", "flow_ref": null, "test_file": "packages/web/scripts/verify-revocation-components.mjs", "test_function": "DESIGN14-001 component AC-2", "verify": "node scripts/sc-sprint14-check.mjs s14v3-design-001 -- node packages/web/scripts/verify-revocation-components.mjs", "test_tier": "e2e", "verification_service": "real Chromium against candidate-owned Storybook on 127.0.0.1:6014, actual LibraryRow, RevocationStatement exports and Base UI Toaster; real wall-clock timers; component boundary only", "unit_test_justified": null, "surface_policy": null, "scenario": {"primary": false, "tier": "visible", "test_tier": "e2e", "verification_service": "real Chromium against candidate-owned Storybook on 127.0.0.1:6014, actual LibraryRow, RevocationStatement exports and Base UI Toaster; real wall-clock timers; component boundary only", "topology": "single-node", "negative_control": {"would_fail_if": ["announceUnshared omits the helper, uses high priority, or expires at 5 seconds"]}, "evidence": {"artifact_type": "screenshot", "required_capture": true}, "cases": [{"start_ref": "real_component_story", "action": {"actor": "user", "steps": ["GIVEN the actual Base UI Toaster is mounted WHEN the control invokes the actual announceUnshared(documentId, 37) export THEN one success toast says Unshared and the exact announcement sentence, carries the announcement hook and bound 37, has dialog role in the polite region without aria-hidden or an alert copy, remains at 6000 ms and is absent at 12000 ms on real wall-clock time."]}, "end_state": {"must_observe": ["one success toast says Unshared and the exact announcement sentence, carries the announcement hook and bound 37, has dialog role in the polite region without aria-hidden or an alert copy, remains at 6000 ms and is absent at 12000 ms on real wall-clock time."], "must_not_observe": ["A substituted helper, fake timer, network interception, or a full-application verification claim"]}}]}, "maps_to_ac": null}, {"id": "AC-3", "type": "acceptance_criterion", "primary": false, "description": "GIVEN one actual success toast exists WHEN announceUnshared is repeated for the same document with 83 seconds THEN exactly one toast and one row sentence show 83; rendering the actual row shared removes its bound and shows the address; rendering fresh private props removes the bound and leaves the pip empty. This proves component prop behavior, not persisted session or token behavior.", "flow_ref": null, "test_file": "packages/web/scripts/verify-revocation-components.mjs", "test_function": "DESIGN14-001 component AC-3", "verify": "node scripts/sc-sprint14-check.mjs s14v3-design-001 -- node packages/web/scripts/verify-revocation-components.mjs", "test_tier": "e2e", "verification_service": "real Chromium against candidate-owned Storybook on 127.0.0.1:6014, actual LibraryRow, RevocationStatement exports and Base UI Toaster; real wall-clock timers; component boundary only", "unit_test_justified": null, "surface_policy": null, "scenario": {"primary": false, "tier": "visible", "test_tier": "e2e", "verification_service": "real Chromium against candidate-owned Storybook on 127.0.0.1:6014, actual LibraryRow, RevocationStatement exports and Base UI Toaster; real wall-clock timers; component boundary only", "topology": "single-node", "negative_control": {"would_fail_if": ["A repeated same-document call stacks toasts or the row ignores share props"]}, "evidence": {"artifact_type": "event_log", "required_capture": true}, "cases": [{"start_ref": "real_component_story", "action": {"actor": "user", "steps": ["GIVEN one actual success toast exists WHEN announceUnshared is repeated for the same document with 83 seconds THEN exactly one toast and one row sentence show 83; rendering the actual row shared removes its bound and shows the address; rendering fresh private props removes the bound and leaves the pip empty. This proves component prop behavior, not persisted session or token behavior."]}, "end_state": {"must_observe": ["exactly one toast and one row sentence show 83; rendering the actual row shared removes its bound and shows the address; rendering fresh private props removes the bound and leaves the pip empty. This proves component prop behavior, not persisted session or token behavior."], "must_not_observe": ["A substituted helper, fake timer, network interception, or a full-application verification claim"]}}]}, "maps_to_ac": null}, {"id": "AC-4", "type": "acceptance_criterion", "primary": false, "description": "GIVEN the actual Base UI Toaster and shared LibraryRow WHEN the control invokes the actual announceUnshareRefused(documentId) export THEN one error alertdialog says The link may still work and the exact fixed refusal description, has an alert copy, has no bound or number, remains after 12000 ms, and leaves the Shared row unchanged. Authentication rejection remains an application proof.", "flow_ref": null, "test_file": "packages/web/scripts/verify-revocation-components.mjs", "test_function": "DESIGN14-001 component AC-4", "verify": "node scripts/sc-sprint14-check.mjs s14v3-design-001 -- node packages/web/scripts/verify-revocation-components.mjs", "test_tier": "e2e", "verification_service": "real Chromium against candidate-owned Storybook on 127.0.0.1:6014, actual LibraryRow, RevocationStatement exports and Base UI Toaster; real wall-clock timers; component boundary only", "unit_test_justified": null, "surface_policy": null, "scenario": {"primary": false, "tier": "visible", "test_tier": "e2e", "verification_service": "real Chromium against candidate-owned Storybook on 127.0.0.1:6014, actual LibraryRow, RevocationStatement exports and Base UI Toaster; real wall-clock timers; component boundary only", "topology": "single-node", "negative_control": {"would_fail_if": ["Refusal includes a bound, is low priority, or auto-expires"]}, "evidence": {"artifact_type": "screenshot", "required_capture": true}, "cases": [{"start_ref": "real_component_story", "action": {"actor": "user", "steps": ["GIVEN the actual Base UI Toaster and shared LibraryRow WHEN the control invokes the actual announceUnshareRefused(documentId) export THEN one error alertdialog says The link may still work and the exact fixed refusal description, has an alert copy, has no bound or number, remains after 12000 ms, and leaves the Shared row unchanged. Authentication rejection remains an application proof."]}, "end_state": {"must_observe": ["one error alertdialog says The link may still work and the exact fixed refusal description, has an alert copy, has no bound or number, remains after 12000 ms, and leaves the Shared row unchanged. Authentication rejection remains an application proof."], "must_not_observe": ["A substituted helper, fake timer, network interception, or a full-application verification claim"]}}]}, "maps_to_ac": null}, {"id": "AC-5", "type": "acceptance_criterion", "primary": false, "description": "GIVEN the sticky actual refusal toast WHEN announceUnshared(documentId, 37) is invoked THEN the same DOM toast is replaced with one success dialog using exact announcement wording and bound 37, no aria-hidden or alert copy, and a restarted real timeout that remains at 6000 ms and removes it by 12000 ms.", "flow_ref": null, "test_file": "packages/web/scripts/verify-revocation-components.mjs", "test_function": "DESIGN14-001 component AC-5", "verify": "node scripts/sc-sprint14-check.mjs s14v3-design-001 -- node packages/web/scripts/verify-revocation-components.mjs", "test_tier": "e2e", "verification_service": "real Chromium against candidate-owned Storybook on 127.0.0.1:6014, actual LibraryRow, RevocationStatement exports and Base UI Toaster; real wall-clock timers; component boundary only", "unit_test_justified": null, "surface_policy": null, "scenario": {"primary": false, "tier": "visible", "test_tier": "e2e", "verification_service": "real Chromium against candidate-owned Storybook on 127.0.0.1:6014, actual LibraryRow, RevocationStatement exports and Base UI Toaster; real wall-clock timers; component boundary only", "topology": "single-node", "negative_control": {"would_fail_if": ["Same-id replacement keeps refusal priority or sticky timeout"]}, "evidence": {"artifact_type": "screenshot", "required_capture": true}, "cases": [{"start_ref": "real_component_story", "action": {"actor": "user", "steps": ["GIVEN the sticky actual refusal toast WHEN announceUnshared(documentId, 37) is invoked THEN the same DOM toast is replaced with one success dialog using exact announcement wording and bound 37, no aria-hidden or alert copy, and a restarted real timeout that remains at 6000 ms and removes it by 12000 ms."]}, "end_state": {"must_observe": ["the same DOM toast is replaced with one success dialog using exact announcement wording and bound 37, no aria-hidden or alert copy, and a restarted real timeout that remains at 6000 ms and removes it by 12000 ms."], "must_not_observe": ["A substituted helper, fake timer, network interception, or a full-application verification claim"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "Component AC-1 is proven by the actual exports in real Chromium; full application AC-1 remains mandatory on Library candidate.", "maps_to_ac": "AC-1", "verify": "node scripts/sc-sprint14-check.mjs s14v3-design-001 -- node packages/web/scripts/verify-revocation-components.mjs"}, {"id": "TC-2", "type": "test_criterion", "description": "Component AC-2 is proven by the actual exports in real Chromium; full application AC-2 remains mandatory on Library candidate.", "maps_to_ac": "AC-2", "verify": "node scripts/sc-sprint14-check.mjs s14v3-design-001 -- node packages/web/scripts/verify-revocation-components.mjs"}, {"id": "TC-3", "type": "test_criterion", "description": "Component AC-3 is proven by the actual exports in real Chromium; full application AC-3 remains mandatory on Library candidate.", "maps_to_ac": "AC-3", "verify": "node scripts/sc-sprint14-check.mjs s14v3-design-001 -- node packages/web/scripts/verify-revocation-components.mjs"}, {"id": "TC-4", "type": "test_criterion", "description": "Component AC-4 is proven by the actual exports in real Chromium; full application AC-4 remains mandatory on Library candidate.", "maps_to_ac": "AC-4", "verify": "node scripts/sc-sprint14-check.mjs s14v3-design-001 -- node packages/web/scripts/verify-revocation-components.mjs"}, {"id": "TC-5", "type": "test_criterion", "description": "Component AC-5 is proven by the actual exports in real Chromium; full application AC-5 remains mandatory on Library candidate.", "maps_to_ac": "AC-5", "verify": "node scripts/sc-sprint14-check.mjs s14v3-design-001 -- node packages/web/scripts/verify-revocation-components.mjs"}]}
-->
