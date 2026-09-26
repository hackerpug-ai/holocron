# DESIGN13-001 — A public row states `Public` beside its pip, in a reserved gutter, fading in on settle

> Sprint: [`sprint-13-what-is-public-under-his-name-is-answerable-by-scanning`](./SPRINT.md) · Sequence: 13 · Wave: A
> AGENT: planner=frontend-designer | implementer=frontend-designer | reviewer=nextjs-reviewer
> POINTS: 3 · TYPE: DESIGN · PRIORITY: P0
> Status: ✅ Completed

Commit: a1d35123e9a3caa37e96976a60c81c9293cc8b0c
> PROPOSED-BY: frontend-designer · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=frontend-designer | implementer=frontend-designer | reviewer=nextjs-reviewer
Proposed By: frontend-designer

## BACKGROUND

**Problem.** A public Library row is marked only by an 8px filled dot whose one word is an aria-label. Nothing on any row reads `Public`.

**Why it matters.** UC-SHARE-02 promises that what is public under the operator's name is answerable by scanning. T-SHARE-009 needs the row to state it is already public before any further share action. A colour-fill difference on an 8px dot among 200 rows is not scannable, and it is not a statement.

**Current.** Observed at HEAD 91c34a0af. ShareStatePip.tsx:52-63 renders the dot variant as a bare `role="img"` span with aria-label `Shared`/`Unshared` and no text. LibraryRow.tsx:80 mounts it in ItemMedia, which is content-sized. The settle pulse (ShareStatePip.tsx:18-49, globals.css:127) exists and fires only on a prop change after mount.

**Desired.** The dot variant shows the word `Public` beside a filled dot on shared rows only, inside a fixed-width gutter on every row. The word fades in with the pip when the settled refetch flips `shared`, the dot pulses once, and nothing shifts. The accessible name is unchanged.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST render the visible word `Public` inside the dot variant of ShareStatePip only when `shared` is true, conditionally rendered (not hidden by opacity or visibility)
- MUST: MUST keep `role="img"`, aria-label `Shared`/`Unshared`, `data-share-affordance="pip"` and `data-pulsing` on the pip element, and mark the visible word `aria-hidden="true"`
- MUST: MUST give the dot variant a fixed width that fits `Public` at text-ui-sm on EVERY row, so every title shares one left edge
- MUST: MUST fade the word in with the pip's existing 150ms colour transition (Tailwind v4 `starting:opacity-0` + `transition-opacity`), and keep the scale pulse under `motion-safe:`
- MUST: MUST write the spec first and capture its RED under `.tmp/DESIGN13-001/cycle-1/red/`
- NEVER: NEVER render a visible `Private`, `Unshared` or `Not public` word on a row
- NEVER: NEVER change the pulse trigger, PULSE_MS or the `pip-pulse` keyframe; the pulse already fires only on a settled prop change
- NEVER: NEVER add a new ShareStatePip variant, a new component, or a second pip/label element outside ShareStatePip
- NEVER: NEVER write LibraryRowActions.tsx, LibraryScreen.tsx, LibraryData.tsx, FilterBar.tsx, useShareMutation.ts or any server/platform file
- NEVER: NEVER locate a row by title; locate by `[data-document-id]`
- NEVER: NEVER write to the database from the spec: psql is SELECT-only, and document 200 is shared and restored only through the product's row menu
- STRICTLY: STRICTLY existing tokens: `text-ui-sm`, `text-success`, `bg-success`, `border-border-strong`; no hex, no inline style
- STRICTLY: STRICTLY the badge variant (ShareControl's surface) is untouched
- STRICTLY: STRICTLY imports from packages/web/e2e/sprint-10/library-world.ts (signIn, psqlRows, pgCount) are read-only reuse

## SPECIFICATION

**Objective:** Make a public Library row say `Public` in words beside its pip, in a fixed gutter, appearing only when the share has settled, so the public set is readable by scanning and an already-public row is recognisable before any further share action.

**Success state:** On the R5 world, /library?share=shared shows 26 rows reading `Public` equal to psql's 26 ids; the research-deep-published view shows exactly 7 of 35 with one shared title edge; sharing document 200 turns it `Public` (8 in the cell) with one post-settle pulse and no shift, and unsharing returns it to `f|NULL` and 7. The spec's 4 ACs pass against the held stack.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **share_audit_world_held** (cli): Sprint 13's held R5 world: E2E_SEED_MODE=search on the private cluster 127.0.0.1:55413, database holocron_test_s13_gate, HOLO_DANGEROUS_ALLOW_PROD_DB=1, local inference fleet up (gate steps 1-5)
  - `E2E_SEED_MODE=search E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `e2e-web: seed gate passed in <seconds>s (documents=200 document_assets=6)`, then a line starting `e2e-web: holding`
  - `"$PG18/psql" "$DATABASE_URL" -Atc "select count(*), count(*) filter (where is_public), count(*) filter (where not is_public) from documents"` prints exactly `200|26|174`
  - the cell research + deep + published holds 35 documents, 7 of them public: b00000000014, b00000000016, b0000000001c, b00000000028, b0000000002e, b00000000034, b0000000003a (full ids `00000000-0000-4000-8000-<suffix>`)
  - document 200 `00000000-0000-4000-8000-b000000000c8` reads `f|NULL` and is the first row of both /library and the cell view (gate step 27 `target_row_index_in_cell: 1`)
  - the spec's own preflight is SELECT-only (psqlRows / pgCount from packages/web/e2e/sprint-10/library-world.ts) and throws by name on any mismatch; no INSERT and no UPDATE anywhere, and the 19 standing documents are never unshared (R5)
- **operator_session_real_form** (ui_flow): The operator signed in through the REAL /sign-in form; the cookie is minted by BetterAuth into real D1
  - `signIn(page)` from packages/web/e2e/sprint-10/library-world.ts drives `[data-testid="sign-in-form"]` and lands on /chats
  - the only legal storageState is the empty form `{ cookies: [], origins: [] }`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — every public row in the archive states Public, and that set is exactly Postgres's 26

**GIVEN** the R5 world is held (200 documents, 26 public) and the operator is signed in at 1440x1000  
**WHEN** the operator opens `/library?share=shared` and reads every rendered row without opening a document  
**THEN** the rows whose `[data-share-affordance="pip"]` shows the visible word `Public` number exactly `26`, and their `data-document-id` set equals `select id from documents where is_public`

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts` |
| Test function | `DESIGN13-001 AC-1 every public row in the archive states Public, and that set is exactly Postgres's 26` |
| Tier | `e2e` |
| Verification service | real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts --project=chromium --grep "DESIGN13-001 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate
- **negative control** — would fail if:
  - the dot variant still renders a bare 8px dot with no visible word, so 0 rows show `Public` (today's ShareStatePip.tsx:52-63)
  - the word is rendered on every row regardless of `shared` (a static label), so rows reading `Public` would not equal the psql id set
  - the word is hidden with opacity or visibility instead of not rendered, so textContent reads `Public` on unshared rows too
  - the indicator is disconnected from documents.list isPublic and hardcoded, so the id set differs from Postgres
- **evidence**: db_query (capture required: True)
- **case 1** — start `share_audit_world_held` · actor: user
  - step: run the SELECT-only preflight and read `select id from documents where is_public order by id` (26 ids)
  - step: `signIn(page)`, then `page.goto('/library?share=shared')` at 1440x1000
  - step: for every `[data-testid="library-row"]`, read `data-document-id` and the `innerText` of its `[data-share-affordance="pip"]`
  - step: read `[data-testid="library-result-count"]`
  - must_observe: exactly `26` `[data-testid="library-row"]` elements, each with one `[data-share-affordance="pip"]` whose innerText is exactly `Public`
  - must_observe: the sorted set of those 26 `data-document-id` values === the 26 ids psql returns
  - must_observe: `[data-testid="library-result-count"]` reads `26 documents`
  - must_not_observe: `0` rows whose pip shows `Public` (the RED signature)
  - must_not_observe: any pip whose innerText is `Private`, `Unshared` or `Not public`
  - must_not_observe: a row id outside the psql set, or a psql id missing from the rows

</details>

### AC-2 — in the research-deep-published cell exactly 7 of 35 rows read Public, word and aria agree, and titles share one left edge

**GIVEN** the R5 world is held and the operator is signed in at 1440x1000  
**WHEN** the operator opens `/library?category=research&type=deep&status=published`  
**THEN** `35` rows render, exactly `7` show `Public` and equal psql's cell ids, the other `28` show no word, every pip shows `Public` if and only if its aria-label is `Shared`, and every row's title link has the same bounding-box x

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts` |
| Test function | `DESIGN13-001 AC-2 in the research-deep-published cell exactly 7 of 35 rows read Public, word and aria agree, and titles share one left edge` |
| Tier | `e2e` |
| Verification service | real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts --project=chromium --grep "DESIGN13-001 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate
- **negative control** — would fail if:
  - the label is content-sized, so titles on public rows start further right than on the 28 private rows and the x values differ
  - the pip's accessible name becomes `Shared Public` because the visible word is not aria-hidden, breaking DESIGN12-002's pinned aria-label
  - the word is keyed off a static prop or the Shared filter instead of each row's own isPublic, so the 7 differ from the psql cell set
  - a second pip or label element is added outside ShareStatePip, so a row carries 2 `[data-share-affordance="pip"]`
- **evidence**: db_query (capture required: True)
- **case 1** — start `share_audit_world_held` · actor: user
  - step: `signIn(page)`, then `page.goto('/library?category=research&type=deep&status=published')` at 1440x1000
  - step: read psql `select id from documents where is_public and category='research' and research_type='deep' and status='published' order by id`
  - step: for every `[data-testid="library-row"]`: count its `[data-share-affordance="pip"]`, read the pip's `aria-label` and `innerText`, and read `boundingBox().x` of the row's title link `a[href^="/library/"]`
  - step: read the `aria-hidden` attribute of the element holding the visible word
  - must_observe: exactly `35` rows and `[data-testid="library-result-count"]` reading `35 documents`
  - must_observe: exactly `7` pips with innerText `Public`, and their row ids === the 7 psql ids ending `14`, `16`, `1c`, `28`, `2e`, `34`, `3a`
  - must_observe: `28` pips with empty innerText, each with aria-label `Unshared`; `7` with aria-label exactly `Shared`
  - must_observe: every row holds exactly `1` `[data-share-affordance="pip"]`
  - must_observe: the 35 title-link x values span `0` px (max - min <= 0.5)
  - must_observe: the visible word's element carries `aria-hidden="true"`
  - must_not_observe: a pip reading `Public` whose aria-label is `Unshared`, or aria-label `Shared` with no `Public`
  - must_not_observe: an aria-label other than exactly `Shared` or `Unshared` (for example `Shared Public`)
  - must_not_observe: title-link x values that differ between public and private rows by more than 0.5 px
  - must_not_observe: `0` rows reading `Public`

</details>

### AC-3 — sharing document 200 from its row turns it Public only after the write settles, with one pulse and no layout shift

**GIVEN** the R5 world is held, document 200 `00000000-0000-4000-8000-b000000000c8` reads `f|NULL`, and the operator is on `/library?category=research&type=deep&status=published` at 1440x1000  
**WHEN** the operator opens that row's `More actions` menu and presses `Share`  
**THEN** the row shows `Public` with `0` navigations, rows reading `Public` go from `7` to `8`, no sampled frame shows `Public` while psql reads `f`, the pip pulses exactly once and only after the documents.share response, the title's x moves `0` px, and the menu then offers `Unshare` and no `Share`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts` |
| Test function | `DESIGN13-001 AC-3 sharing document 200 from its row turns it Public only after the write settles, with one pulse and no layout shift` |
| Tier | `e2e` |
| Verification service | real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts --project=chromium --grep "DESIGN13-001 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate
- **negative control** — would fail if:
  - the word or pip flips in onMutate (optimistic), so a frame shows `Public` while psql still reads `f` and a pulse fires before the documents.share response
  - the row is not re-rendered after the write (no list refetch), so it keeps its hollow ring and no word until a reload
  - the label is conditionally sized, so the title shifts right when `Public` appears
  - the Share item is still the empty no-op Server Action, so psql stays `f|NULL` and the row never changes
- **evidence**: db_query (capture required: True)
- **case 1** — start `share_audit_world_held` · actor: user
  - step: `signIn(page)`, `page.goto('/library?category=research&type=deep&status=published')`, arm a `page.on('framenavigated')` counter and record `page.url()`
  - step: locate `[data-document-id="00000000-0000-4000-8000-b000000000c8"]`; record its title-link x; assert its pip innerText is empty and aria-label `Unshared`
  - step: with `page.evaluate` (never addInitScript), attach a MutationObserver to that pip recording `{ t: Date.now(), pulsing: data-pulsing, text: innerText }` on every attribute or child change
  - step: open `More actions`, click `Share`; record `Date.now()` when `page.waitForResponse` for `documents.share` resolves
  - step: until the pip reads `Public` (max 10000 ms), every 50 ms read the pip innerText and psql `select is_public from documents where id='00000000-0000-4000-8000-b000000000c8'` and count samples where text is `Public` while psql is `f`
  - step: re-read the title-link x, count rows reading `Public`, open `More actions` and read its items, press Escape
  - step: in `finally`, unshare document 200 through the same row menu if psql does not read `f|NULL`
  - must_observe: the pip innerText is `Public` and aria-label `Shared`; psql prints `t`
  - must_observe: rows reading `Public` in the cell view: `8`
  - must_observe: `0` samples where the pip read `Public` while psql read `f`
  - must_observe: exactly `1` observer record with `data-pulsing="true"`, and its `t` >= the documents.share response time
  - must_observe: title-link x delta `0` px (<= 0.5)
  - must_observe: framenavigated count `0` and `page.url()` byte-identical
  - must_observe: the menu holds exactly `1` item reading `Unshare` and `0` reading `Share`
  - must_not_observe: a `data-pulsing="true"` record timed before the documents.share response
  - must_not_observe: `2` or more pulse records for one share
  - must_not_observe: the row still showing an empty pip after psql reads `t`
  - must_not_observe: a title-link x shift greater than 0.5 px
  - must_not_observe: a menu item reading `Share` on the now-public row

</details>

### AC-4 — unsharing document 200 removes the word, restores 7, and never prints a private label

**GIVEN** document 200 was shared in AC-3's leg and reads `t` with the operator on `/library?category=research&type=deep&status=published`  
**WHEN** the operator presses `Unshare` from that row's menu  
**THEN** the pip returns to aria-label `Unshared` with empty innerText, rows reading `Public` return to `7`, the title's x moves `0` px, psql prints `f|NULL`, and no row anywhere shows `Private` or `Unshared` as visible text

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts` |
| Test function | `DESIGN13-001 AC-4 unsharing document 200 removes the word, restores 7, and never prints a private label` |
| Tier | `e2e` |
| Verification service | real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts --project=chromium --grep "DESIGN13-001 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate
- **negative control** — would fail if:
  - the word is left mounted with opacity 0 after unshare, so innerText still reads `Public`
  - the unshared state renders a visible `Private` or `Unshared` word, which the sleeping-device holdout forbids asserting from a failed read
  - the mutation is a no-op stub, so psql never returns to `f|NULL`
  - the row does not re-render after the unshare, so 8 rows still read `Public`
- **evidence**: db_query (capture required: True)
- **case 1** — start `share_audit_world_held` · actor: user
  - step: share document 200 from its row and wait for `Public` (AC-3's leg)
  - step: arm a `page.on('request')` collector over `/api/trpc` (watch only, never page.route)
  - step: record the title-link x, open `More actions`, click `Unshare`, wait until the pip's aria-label reads `Unshared` (max 10000 ms)
  - step: read the pip innerText, the title-link x, the count of rows reading `Public`, and psql `select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'`
  - step: scan the innerText of every `[data-share-affordance="pip"]` on the page
  - must_observe: exactly `1` collected /api/trpc path contains `documents.unshare`
  - must_observe: the pip aria-label is `Unshared` and its innerText is empty
  - must_observe: rows reading `Public` in the cell view: `7`
  - must_observe: psql prints exactly `f|NULL`
  - must_observe: title-link x delta `0` px (<= 0.5)
  - must_observe: `0` pips on the page whose innerText is `Private`, `Unshared` or `Not public`
  - must_not_observe: `0` documents.unshare requests on the /api/trpc wire (the no-op start signature)
  - must_not_observe: `8` rows reading `Public` after the unshare settled
  - must_not_observe: a pip whose innerText is still `Public` with aria-label `Unshared`
  - must_not_observe: psql `t` or a non-NULL share_token after the unshare settled

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | Exactly 26 rows show the visible word `Public` on /library?share=shared when the R5 world is held. | AC-1 | e2e | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts --project=chromium --grep "DESIGN13-001 AC-1"` |
| TC-2 | A pip shows `Public` only when its aria-label is `Shared` in the research-deep-published view. | AC-2 | e2e | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts --project=chromium --grep "DESIGN13-001 AC-2"` |
| TC-3 | Zero pulse records precede the documents.share response when document 200 is shared from its row. | AC-3 | e2e | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts --project=chromium --grep "DESIGN13-001 AC-3"` |
| TC-4 | psql reports `f|NULL` for document 200 after the row's Unshare settles. | AC-4 | e2e | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts --project=chromium --grep "DESIGN13-001 AC-4"` |

## READING LIST (canonical pattern first)

- `packages/web/components/molecules/ShareStatePip.tsx` :18-64 — the settle-only pulse effect (keep) and the dot variant this task extends
- `packages/web/components/organisms/LibraryRow.tsx` :64-82 — ItemMedia mount of the dot pip; the shared-audit border logic stays as is
- `packages/web/app/globals.css` :127-131 — the `pip-pulse` keyframe (read-only)
- `packages/web/components/molecules/LibraryRowActions.tsx` :57-73 — Unshare vs Share toggle item that AC-3 reads (read-only)
- `packages/web/e2e/sprint-10/library-world.ts` :150-176, 525-560 — signIn, psqlRows, pgCount to reuse
- `.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/TASK-DESIGN12-002.md` :22-37, 355-380 — the pinned aria-label and data-share-affordance contract this task must not break

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/components/molecules/ShareStatePip.tsx (MODIFY)
- packages/web/components/molecules/ShareStatePip.stories.tsx (MODIFY)
- packages/web/components/organisms/LibraryRow.tsx (MODIFY)
- packages/web/components/organisms/LibraryRow.stories.tsx (MODIFY)
- packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts (NEW)
- .tmp/DESIGN13-001/** (NEW)

**WRITE-PROHIBITED**

- packages/web/components/molecules/LibraryRowActions.tsx - DESIGN12-002's; its Unshare-only toggle already covers no-second-share
- packages/web/components/screens/LibraryScreen.tsx - LIB13-001 (props, Show more) and DESIGN13-003 (empty branch)
- packages/web/components/library/** and packages/web/app/(app)/library/** - LIB13-001, LIB13-002, BFF13-002
- packages/web/components/molecules/FilterBar.tsx - DESIGN13-002
- packages/web/app/globals.css - the pulse keyframe is settled
- packages/web/components/ui/** - Open Code primitives are never edited
- packages/web/playwright.config.ts and packages/web/e2e/sprint-13/share-audit-world.ts - E2E13-001
- packages/web/e2e/sprint-10/** and packages/web/e2e/sprint-12/** - imported read-only, never edited
- .spec/e2e-policy/** - no amendment needed; library-row and library-result-count are already governed targets
- packages/web/server/** and packages/platform/** - no data change

**SUPERSEDES** (existing test-like files this task modifies)

- packages/web/components/molecules/ShareStatePip.stories.tsx
- packages/web/components/organisms/LibraryRow.stories.tsx

## CAPABILITY CHAIN

- **touches**: CAP-BFF-04
- **provide**: visible `Public` text inside [data-share-affordance="pip"] on every shared LibraryRow, and none on unshared rows
- **provide**: a fixed-width share gutter so a share flip causes no title movement
- **consume**: LibraryDocument.shared from documents.list isPublic (LibraryData.tsx:52,170)
- **consume**: DESIGN12-002's data-share-affordance/data-share-surface attributes and the canShare guard
- **consume**: the settle-only list refetch (LIB12-001, BFF13-002) that flips the prop and triggers the pulse
- **boundary_contract**: share STATE stays on the row inside ShareStatePip; the ··· menu keeps carrying actions only (roadmap design note)
- **boundary_contract**: the visible word is a pure function of the `shared` prop: rendered iff shared, never optimistic, never left mounted invisibly
- **boundary_contract**: the pip's accessible name stays exactly `Shared`/`Unshared` (DESIGN12-002 AC-1 pins it); the visible word is aria-hidden
- **boundary_contract**: an unshared row prints NO word: the product never states `Private` from a read that may have failed
- **boundary_contract**: the gutter width is fixed on every row, so a flip never shifts layout (PRD motion table: never a change that shifts layout)

## DESIGN / CODE PATTERN

**References**

- .spec/prds/web-client/07-uc-share.md (UC-SHARE-02 AC-1, AC-4)
- .spec/prds/web-client/11-e2e-testing-criteria.md (T-SHARE-006, T-SHARE-009)
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md (Motion table: Library row share-state pip)
- .spec/scenarios/UC-SHARE-02/share-state-is-readable-by-scanning-and-the-public-set-is-one-filter-a.scenario.md
- .spec/scenarios/UC-SHARE-02/a-toggled-row-changes-state-immediately-and-warns-against-re-sharing.scenario.md
- .spec/prds/web-client/tasks/sprint-13-what-is-public-under-his-name-is-answerable-by-scanning/SPRINT.md (gate steps 16, 18-20, 22-24, 28-29)

**Interaction notes**

- DOT VARIANT: the `role="img"` span becomes an inline-flex wrapper of fixed width (for example `w-14`, sized to fit `Public` at text-ui-sm) holding the 8px dot span and, only when shared, `<span aria-hidden="true" className="text-ui-sm text-success transition-opacity duration-150 starting:opacity-0">Public</span>`. aria-label, role, data-share-affordance and data-pulsing stay on the wrapper.
- PULSE: the existing `motion-safe:data-[pulsing=true]:animate-[pip-pulse_300ms_ease-in-out_1]` moves onto the dot span (so the word does not scale), driven by the wrapper's data-pulsing via a `group` / `group-data-[pulsing=true]:` selector.
- ASYMMETRY: public rows carry the word; private rows carry only the hollow ring. The exceptions are what a scan looks for, and the product never asserts `Private`.
- GUTTER: the fixed wrapper width is what keeps every ItemMedia the same width, so titles share one left edge and a flip moves nothing.
- VOCABULARY: the visible word is `Public` (the scenario literal and the existing `Public since` copy); the accessible name stays `Shared`/`Unshared` because sprint-12 ACs pin it. The word is aria-hidden so it is announced once.
- STORIES: ShareStatePip gains `Dot Shared` / `Dot Unshared`; LibraryRow's `Shared` story shows the word. Storybook is a review aid, not the proof.
- SPEC: `page.goto` uses relative paths (`/library?...`); rows are located by `[data-document-id]`; the MutationObserver is attached with `page.evaluate`, never addInitScript (banned by the surface policy).

**Pattern:** One molecule, one state prop: ShareStatePip renders every share-state visual from `shared` alone; LibraryRow only mounts it. The settle-only pulse effect already in ShareStatePip is the template for the word's entrance.

**Pattern source:** `packages/web/components/molecules/ShareStatePip.tsx:31-64`

**Anti-pattern:** A `labelled` prop or third variant; rendering the word with opacity-0 when unshared; a visible `Private` label; a content-sized label that shifts the title; putting the word in LibraryRow outside the pip; flipping the word in onMutate; changing the pip's aria-label.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing test FIRST and capture its RED output under `.tmp/DESIGN13-001/cycle-1/red/`, then the minimum code to turn it GREEN, then refactor. Never write implementation before its RED is on disk. AC-1 and AC-2 need only this task. AC-3 and AC-4 toggle document 200 and depend on the list refetching after a settled share: at wave A that is LIB12-001's invalidation of the plain list query. Once LIB13-001 makes the list infinite, AC-3 and AC-4 stay RED until BFF13-002's `pathFilter()` lands (wave D); record that honestly and re-run the lane after wave D. Every run ends with document 200 at `f|NULL`.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (before any product edit) | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts --project=chromium --grep "DESIGN13-001 AC-1"` | fails with `0` rows whose pip shows `Public` on the 26-public world; output under .tmp/DESIGN13-001/cycle-1/red/ |
| GREEN (lane) | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts --project=chromium` | exit 0 and `4 passed` |
| restore | `"$PG18/psql" "$DATABASE_URL" -Atc "select (select count(*) from documents where is_public), is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"` | exactly `26|f|NULL` |
| governed surface policy | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` | exit 0 |
| sprint-12 pip contract regression (on sprint 12's held default world, its gate steps 1-4) | `E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts --project=chromium` | exit 0, 0 failed (the pip's aria-label and data-share-affordance are unchanged) |
| Storybook build | `cd packages/web && pnpm sandbox:capture` | exit 0 |
| lint + typecheck + boundaries (web) | `pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error components/molecules/ShareStatePip.tsx components/molecules/ShareStatePip.stories.tsx components/organisms/LibraryRow.tsx components/organisms/LibraryRow.stories.tsx e2e/sprint-13/design13-001-row-reads-public.spec.ts && pnpm --filter @holocron/web typecheck && pnpm --filter @holocron/web fallow:boundaries` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED |

## AGENT ASSIGNMENT

- planner `frontend-designer` / implementer `frontend-designer` / reviewer `nextjs-reviewer`
- Rationale: Row share-state presentation (pip, visible label, gutter, settle motion) is a design-system concern on existing molecules and organisms; frontend-designer owns it under the declared Web design suite, reviewed by nextjs-reviewer for the client-component and hydration rules.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/DESIGN13-001/cycle-N/`
- Every verification gate above run and its output captured
- No stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- Every AC proven against REAL services, with its negative control demonstrably failing the stated way
- Every `verify` command selects this task's own test file
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED
- No contradiction with any settled sprint ruling in `SPRINT.md`'s Deferred section or CONTEXT §9 (R1-R8)
- The pip's aria-label and data-share-affordance are byte-identical to DESIGN12-002's contract
- No visible `Private`/`Unshared` word exists anywhere in the diff
- Under `prefers-reduced-motion: reduce` the dot does not scale (the pulse stays behind `motion-safe:`); the colour change and the word still convey the settle (PRD motion table, reduced-motion column)

## DEPENDENCIES

- Depends on: DESIGN12-002, LIB12-001
- Blocks: E2E13-002, E2E13-003, EDGE13-001

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/nextjs-rules/README.md
- ~/Projects/brain/docs/nextjs-testing-rules/README.md
- ~/Projects/brain/docs/REACT-RULES.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

Carried gap (SPRINT.md Deferred): on `/library?q=…` a toggled row's pip and word stay stale until the next search, because sprint 12 forbids invalidating documents.search; this task does not change that. The `shared-audit` row variant (LibraryRow.tsx:64-111) stays unreachable on the live route because no shared-at timestamp exists; it is left for UC-SHARE-03 and not deleted here. Gate steps 16, 18, 19, 20, 22, 23, 24, 28, 29 and 41 exercise this task. SUPERSEDES (flow-closure repair R1, rule 4): this task modifies the existing `packages/web/components/molecules/ShareStatePip.stories.tsx` and `packages/web/components/organisms/LibraryRow.stories.tsx`, so they are listed in top-level `supersedes`; the stories only gain new states and keep every existing story id. human_test_hook: public-rows-read-public-at-a-glance

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version":"1","task_id":"DESIGN13-001","tdd_mode":"red_first","verification_policy":{"requires_tests":true,"requires_red_evidence":true,"requires_seeded_evidence":true},"fixtures":{"share_audit_world_held":{"description":"Sprint 13's held R5 world: E2E_SEED_MODE=search on the private cluster 127.0.0.1:55413, database holocron_test_s13_gate, HOLO_DANGEROUS_ALLOW_PROD_DB=1, local inference fleet up (gate steps 1-5)","seed_method":"cli","records":["`E2E_SEED_MODE=search E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `e2e-web: seed gate passed in <seconds>s (documents=200 document_assets=6)`, then a line starting `e2e-web: holding`","`\"$PG18/psql\" \"$DATABASE_URL\" -Atc \"select count(*), count(*) filter (where is_public), count(*) filter (where not is_public) from documents\"` prints exactly `200|26|174`","the cell research + deep + published holds 35 documents, 7 of them public: b00000000014, b00000000016, b0000000001c, b00000000028, b0000000002e, b00000000034, b0000000003a (full ids `00000000-0000-4000-8000-<suffix>`)","document 200 `00000000-0000-4000-8000-b000000000c8` reads `f|NULL` and is the first row of both /library and the cell view (gate step 27 `target_row_index_in_cell: 1`)","the spec's own preflight is SELECT-only (psqlRows / pgCount from packages/web/e2e/sprint-10/library-world.ts) and throws by name on any mismatch; no INSERT and no UPDATE anywhere, and the 19 standing documents are never unshared (R5)"]},"operator_session_real_form":{"description":"The operator signed in through the REAL /sign-in form; the cookie is minted by BetterAuth into real D1","seed_method":"ui_flow","records":["`signIn(page)` from packages/web/e2e/sprint-10/library-world.ts drives `[data-testid=\"sign-in-form\"]` and lands on /chats","the only legal storageState is the empty form `{ cookies: [], origins: [] }`"]}},"requirements":[{"id":"AC-1","type":"acceptance_criterion","primary":true,"description":"GIVEN the R5 world is held (200 documents, 26 public) and the operator is signed in at 1440x1000 WHEN the operator opens `/library?share=shared` and reads every rendered row without opening a document THEN the rows whose `[data-share-affordance=\"pip\"]` shows the visible word `Public` number exactly `26`, and their `data-document-id` set equals `select id from documents where is_public`","flow_ref":null,"test_file":"packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts","test_function":"DESIGN13-001 AC-1 every public row in the archive states Public, and that set is exactly Postgres's 26","verify":"E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts --project=chromium --grep \"DESIGN13-001 AC-1\"","test_tier":"e2e","verification_service":"real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate","unit_test_justified":null,"surface_policy":".spec/e2e-policy/operator-shell-surface.json","scenario":{"primary":true,"tier":"visible","test_tier":"e2e","verification_service":"real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate","topology":"single-node","negative_control":{"would_fail_if":["the dot variant still renders a bare 8px dot with no visible word, so 0 rows show `Public` (today's ShareStatePip.tsx:52-63)","the word is rendered on every row regardless of `shared` (a static label), so rows reading `Public` would not equal the psql id set","the word is hidden with opacity or visibility instead of not rendered, so textContent reads `Public` on unshared rows too","the indicator is disconnected from documents.list isPublic and hardcoded, so the id set differs from Postgres"]},"evidence":{"artifact_type":"db_query","required_capture":true},"cases":[{"start_ref":"share_audit_world_held","action":{"actor":"user","steps":["run the SELECT-only preflight and read `select id from documents where is_public order by id` (26 ids)","`signIn(page)`, then `page.goto('/library?share=shared')` at 1440x1000","for every `[data-testid=\"library-row\"]`, read `data-document-id` and the `innerText` of its `[data-share-affordance=\"pip\"]`","read `[data-testid=\"library-result-count\"]`"]},"end_state":{"must_observe":["exactly `26` `[data-testid=\"library-row\"]` elements, each with one `[data-share-affordance=\"pip\"]` whose innerText is exactly `Public`","the sorted set of those 26 `data-document-id` values === the 26 ids psql returns","`[data-testid=\"library-result-count\"]` reads `26 documents`"],"must_not_observe":["`0` rows whose pip shows `Public` (the RED signature)","any pip whose innerText is `Private`, `Unshared` or `Not public`","a row id outside the psql set, or a psql id missing from the rows"]}}]},"maps_to_ac":null},{"id":"AC-2","type":"acceptance_criterion","primary":false,"description":"GIVEN the R5 world is held and the operator is signed in at 1440x1000 WHEN the operator opens `/library?category=research&type=deep&status=published` THEN `35` rows render, exactly `7` show `Public` and equal psql's cell ids, the other `28` show no word, every pip shows `Public` if and only if its aria-label is `Shared`, and every row's title link has the same bounding-box x","flow_ref":null,"test_file":"packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts","test_function":"DESIGN13-001 AC-2 in the research-deep-published cell exactly 7 of 35 rows read Public, word and aria agree, and titles share one left edge","verify":"E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts --project=chromium --grep \"DESIGN13-001 AC-2\"","test_tier":"e2e","verification_service":"real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate","unit_test_justified":null,"surface_policy":".spec/e2e-policy/operator-shell-surface.json","scenario":{"primary":false,"tier":"visible","test_tier":"e2e","verification_service":"real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate","topology":"single-node","negative_control":{"would_fail_if":["the label is content-sized, so titles on public rows start further right than on the 28 private rows and the x values differ","the pip's accessible name becomes `Shared Public` because the visible word is not aria-hidden, breaking DESIGN12-002's pinned aria-label","the word is keyed off a static prop or the Shared filter instead of each row's own isPublic, so the 7 differ from the psql cell set","a second pip or label element is added outside ShareStatePip, so a row carries 2 `[data-share-affordance=\"pip\"]`"]},"evidence":{"artifact_type":"db_query","required_capture":true},"cases":[{"start_ref":"share_audit_world_held","action":{"actor":"user","steps":["`signIn(page)`, then `page.goto('/library?category=research&type=deep&status=published')` at 1440x1000","read psql `select id from documents where is_public and category='research' and research_type='deep' and status='published' order by id`","for every `[data-testid=\"library-row\"]`: count its `[data-share-affordance=\"pip\"]`, read the pip's `aria-label` and `innerText`, and read `boundingBox().x` of the row's title link `a[href^=\"/library/\"]`","read the `aria-hidden` attribute of the element holding the visible word"]},"end_state":{"must_observe":["exactly `35` rows and `[data-testid=\"library-result-count\"]` reading `35 documents`","exactly `7` pips with innerText `Public`, and their row ids === the 7 psql ids ending `14`, `16`, `1c`, `28`, `2e`, `34`, `3a`","`28` pips with empty innerText, each with aria-label `Unshared`; `7` with aria-label exactly `Shared`","every row holds exactly `1` `[data-share-affordance=\"pip\"]`","the 35 title-link x values span `0` px (max - min <= 0.5)","the visible word's element carries `aria-hidden=\"true\"`"],"must_not_observe":["a pip reading `Public` whose aria-label is `Unshared`, or aria-label `Shared` with no `Public`","an aria-label other than exactly `Shared` or `Unshared` (for example `Shared Public`)","title-link x values that differ between public and private rows by more than 0.5 px","`0` rows reading `Public`"]}}]},"maps_to_ac":null},{"id":"AC-3","type":"acceptance_criterion","primary":false,"description":"GIVEN the R5 world is held, document 200 `00000000-0000-4000-8000-b000000000c8` reads `f|NULL`, and the operator is on `/library?category=research&type=deep&status=published` at 1440x1000 WHEN the operator opens that row's `More actions` menu and presses `Share` THEN the row shows `Public` with `0` navigations, rows reading `Public` go from `7` to `8`, no sampled frame shows `Public` while psql reads `f`, the pip pulses exactly once and only after the documents.share response, the title's x moves `0` px, and the menu then offers `Unshare` and no `Share`","flow_ref":null,"test_file":"packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts","test_function":"DESIGN13-001 AC-3 sharing document 200 from its row turns it Public only after the write settles, with one pulse and no layout shift","verify":"E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts --project=chromium --grep \"DESIGN13-001 AC-3\"","test_tier":"e2e","verification_service":"real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate","unit_test_justified":null,"surface_policy":".spec/e2e-policy/operator-shell-surface.json","scenario":{"primary":false,"tier":"visible","test_tier":"e2e","verification_service":"real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate","topology":"single-node","negative_control":{"would_fail_if":["the word or pip flips in onMutate (optimistic), so a frame shows `Public` while psql still reads `f` and a pulse fires before the documents.share response","the row is not re-rendered after the write (no list refetch), so it keeps its hollow ring and no word until a reload","the label is conditionally sized, so the title shifts right when `Public` appears","the Share item is still the empty no-op Server Action, so psql stays `f|NULL` and the row never changes"]},"evidence":{"artifact_type":"db_query","required_capture":true},"cases":[{"start_ref":"share_audit_world_held","action":{"actor":"user","steps":["`signIn(page)`, `page.goto('/library?category=research&type=deep&status=published')`, arm a `page.on('framenavigated')` counter and record `page.url()`","locate `[data-document-id=\"00000000-0000-4000-8000-b000000000c8\"]`; record its title-link x; assert its pip innerText is empty and aria-label `Unshared`","with `page.evaluate` (never addInitScript), attach a MutationObserver to that pip recording `{ t: Date.now(), pulsing: data-pulsing, text: innerText }` on every attribute or child change","open `More actions`, click `Share`; record `Date.now()` when `page.waitForResponse` for `documents.share` resolves","until the pip reads `Public` (max 10000 ms), every 50 ms read the pip innerText and psql `select is_public from documents where id='00000000-0000-4000-8000-b000000000c8'` and count samples where text is `Public` while psql is `f`","re-read the title-link x, count rows reading `Public`, open `More actions` and read its items, press Escape","in `finally`, unshare document 200 through the same row menu if psql does not read `f|NULL`"]},"end_state":{"must_observe":["the pip innerText is `Public` and aria-label `Shared`; psql prints `t`","rows reading `Public` in the cell view: `8`","`0` samples where the pip read `Public` while psql read `f`","exactly `1` observer record with `data-pulsing=\"true\"`, and its `t` >= the documents.share response time","title-link x delta `0` px (<= 0.5)","framenavigated count `0` and `page.url()` byte-identical","the menu holds exactly `1` item reading `Unshare` and `0` reading `Share`"],"must_not_observe":["a `data-pulsing=\"true\"` record timed before the documents.share response","`2` or more pulse records for one share","the row still showing an empty pip after psql reads `t`","a title-link x shift greater than 0.5 px","a menu item reading `Share` on the now-public row"]}}]},"maps_to_ac":null},{"id":"AC-4","type":"acceptance_criterion","primary":false,"description":"GIVEN document 200 was shared in AC-3's leg and reads `t` with the operator on `/library?category=research&type=deep&status=published` WHEN the operator presses `Unshare` from that row's menu THEN the pip returns to aria-label `Unshared` with empty innerText, rows reading `Public` return to `7`, the title's x moves `0` px, psql prints `f|NULL`, and no row anywhere shows `Private` or `Unshared` as visible text","flow_ref":null,"test_file":"packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts","test_function":"DESIGN13-001 AC-4 unsharing document 200 removes the word, restores 7, and never prints a private label","verify":"E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts --project=chromium --grep \"DESIGN13-001 AC-4\"","test_tier":"e2e","verification_service":"real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate","unit_test_justified":null,"surface_policy":".spec/e2e-policy/operator-shell-surface.json","scenario":{"primary":false,"tier":"visible","test_tier":"e2e","verification_service":"real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate","topology":"single-node","negative_control":{"would_fail_if":["the word is left mounted with opacity 0 after unshare, so innerText still reads `Public`","the unshared state renders a visible `Private` or `Unshared` word, which the sleeping-device holdout forbids asserting from a failed read","the mutation is a no-op stub, so psql never returns to `f|NULL`","the row does not re-render after the unshare, so 8 rows still read `Public`"]},"evidence":{"artifact_type":"db_query","required_capture":true},"cases":[{"start_ref":"share_audit_world_held","action":{"actor":"user","steps":["share document 200 from its row and wait for `Public` (AC-3's leg)","arm a `page.on('request')` collector over `/api/trpc` (watch only, never page.route)","record the title-link x, open `More actions`, click `Unshare`, wait until the pip's aria-label reads `Unshared` (max 10000 ms)","read the pip innerText, the title-link x, the count of rows reading `Public`, and psql `select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'`","scan the innerText of every `[data-share-affordance=\"pip\"]` on the page"]},"end_state":{"must_observe":["exactly `1` collected /api/trpc path contains `documents.unshare`","the pip aria-label is `Unshared` and its innerText is empty","rows reading `Public` in the cell view: `7`","psql prints exactly `f|NULL`","title-link x delta `0` px (<= 0.5)","`0` pips on the page whose innerText is `Private`, `Unshared` or `Not public`"],"must_not_observe":["`0` documents.unshare requests on the /api/trpc wire (the no-op start signature)","`8` rows reading `Public` after the unshare settled","a pip whose innerText is still `Public` with aria-label `Unshared`","psql `t` or a non-NULL share_token after the unshare settled"]}}]},"maps_to_ac":null},{"id":"TC-1","type":"test_criterion","description":"Exactly 26 rows show the visible word `Public` on /library?share=shared when the R5 world is held.","maps_to_ac":"AC-1","verify":"E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts --project=chromium --grep \"DESIGN13-001 AC-1\""},{"id":"TC-2","type":"test_criterion","description":"A pip shows `Public` only when its aria-label is `Shared` in the research-deep-published view.","maps_to_ac":"AC-2","verify":"E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts --project=chromium --grep \"DESIGN13-001 AC-2\""},{"id":"TC-3","type":"test_criterion","description":"Zero pulse records precede the documents.share response when document 200 is shared from its row.","maps_to_ac":"AC-3","verify":"E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts --project=chromium --grep \"DESIGN13-001 AC-3\""},{"id":"TC-4","type":"test_criterion","description":"psql reports `f|NULL` for document 200 after the row's Unshare settles.","maps_to_ac":"AC-4","verify":"E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts --project=chromium --grep \"DESIGN13-001 AC-4\""}]}
-->

## Handoff

```json
{
  "task": "DESIGN13-001",
  "commit_sha": "a1d35123e9a3caa37e96976a60c81c9293cc8b0c",
  "done": "ShareStatePip's dot variant became a fixed-width (w-16) inline-flex gutter (packages/web/components/molecules/ShareStatePip.tsx:57) that conditionally renders the word `Public` beside the 8px dot only when shared, aria-hidden with the accessible name pinned to Shared/Unshared, faded in via the Tailwind v4 starting-style transition (ShareStatePip.tsx:73), with the one-shot pip-pulse moved onto the dot span through a group/group-data selector and PULSE_MS, the settle-only trigger and the keyframe untouched; the new lane packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts proves all four ACs against the held R5 world with RED then GREEN evidence under .tmp/DESIGN13-001/cycle-1/, and the work merged to main as c84b899e435f1d4297625d80858f7afeef271318.",
  "deviations": [
    "LibraryRow.tsx and both stories files (listed WRITE-ALLOWED/MODIFY) were left byte-untouched because the gutter lives entirely inside ShareStatePip's wrapper and the existing DotShared/DotUnshared story ids already render the new states, keeping the diff a strict subset of WRITE-ALLOWED.",
    "The sprint-12 pip regression was run with E2E_SHARE_GATED=1 added to the task's locked command, without which the playwright config ignores every sprint-12 file and the run aborts with 'No tests found'.",
    "RED evidence for AC-2..AC-4 was captured with a pre-implementation spec revision; after RED only test mechanics changed (restore hardening, the doc200State column bug, HTMLElement typing, biome formatting) with no AC assertion touched, and every GREEN run was re-executed against the final committed bytes."
  ],
  "concerns": [
    "AC-3's 'no Public while psql reads f' oracle samples from Node every ~50-100ms (packages/web/e2e/sprint-13/design13-001-row-reads-public.spec.ts:57 area's psqlScalar plus the AC-3 sample loop), so an optimistic flip shorter than one sample window would be invisible to it — theoretical today because the flip is driven by the settled refetch, but it is a sampling bound, not a proof.",
    "The restore's endpoint fallback (spec line 158) quietly rescues a silent row-menu no-op I saw twice during RED, so a real menu-click regression in this lane would be masked by a console log instead of failing; if AC-4's exactly-one-unshare-on-the-wire assertion ever starts failing, suspect the menu path first.",
    "AC-3/AC-4 are green only while LIB12-001's plain-list invalidation flips the row; once LIB13-001's infinite list lands, the lane goes RED until BFF13-002's pathFilter arrives, and E2E13-002/E2E13-003/EDGE13-001 must not consume the 8-then-7 numbers before that re-run."
  ],
  "findings": [
    "A fresh worktree boots the world with an empty local D1: the operator credential bootstrap fails with HTTP 500 (BetterAuth SCHEMA_MISMATCH, missing user/session/account/verification/rateLimit) until `npx wrangler d1 migrations apply DB --local` is run from packages/web — the task's fixture names Postgres and the fleet but not this step, and it cost two boot failures.",
    "`pnpm e2e:web --hold` releases immediately when stdin hits EOF (a backgrounded harness dies at 'hold released (stdin closed)'), so holds need a held-open stdin pipe, and concurrent runners serialize on a Postgres advisory lock — a sibling lane's live hold makes any second boot exit 4 with 'another run holds the exclusive nonprod database lock'.",
    "The task's AC-3/AC-4 wave-D caveat is currently dormant: LIB13-001's infinite list is not on main, so the four ACs pass today and will genuinely regress to RED only when BFF13-002 lands.",
    "psqlRows trims trailing whitespace, so a two-column SELECT whose last value is an empty string reads back as a one-column row — the trap behind my first doc200State (spec line 57), now fixed by joining the row with '|'."
  ],
  "scope_impact": [
    {
      "target": "E2E13-001",
      "found": "packages/web/playwright.config.ts has no E2E_SHARE_AUDIT_GATED entry in its gatedIgnore array, so sprint-13 specs are collected ungated and the env var in this task's locked verify commands is currently a no-op.",
      "change": "When E2E13-001 adds the sprint-13 gate to the config (webkit-project spread included), release design13-001-row-reads-public.spec.ts only under E2E_SHARE_AUDIT_GATED=1, matching the locked verify strings."
    },
    {
      "target": "SPRINT",
      "found": "The verification protocol's sprint-12 regression command (TASK-DESIGN13-001.md, gate table row 'sprint-12 pip contract regression') omits E2E_SHARE_GATED=1 and fails with 'No tests found' as written.",
      "change": "Add E2E_SHARE_GATED=1 to that gate command wherever the orchestrator stores its gate table (task file and SPRINT.md step), and to any future command that invokes a sprint-12 spec."
    }
  ],
  "feedback": [
    "State the expected psql output shape (`t|<token>` vs `f|NULL`) next to each oracle command in the FIXTURES section — my first spec helper read only the first column and every f|NULL comparison silently miscompared.",
    "Add a pre-step to the share_audit_world_held fixture for fresh worktrees: run `npx wrangler d1 migrations apply DB --local` from packages/web before the first `pnpm e2e:web` boot, or the operator bootstrap 500s.",
    "Document the hold's stdin contract in the fixture (`--hold` exits cleanly on stdin EOF; backgrounded callers must pipe a held-open stdin) and note that the advisory lock serializes concurrent boots, since every implementer in this sprint will hit both."
  ]
}
```
