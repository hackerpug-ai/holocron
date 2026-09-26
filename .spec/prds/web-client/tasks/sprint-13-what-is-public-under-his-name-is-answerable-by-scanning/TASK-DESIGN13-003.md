# DESIGN13-003 — The Shared filter with nothing public states `Nothing is public`, not a generic no-matches

> Sprint: [`sprint-13-what-is-public-under-his-name-is-answerable-by-scanning`](./SPRINT.md) · Sequence: 13 · Wave: C
> AGENT: planner=frontend-designer | implementer=frontend-designer | reviewer=nextjs-reviewer
> POINTS: 2 · TYPE: DESIGN · PRIORITY: P1
> Status: ✅ Completed

Commit: f6ecbe18f77a1a7ab78dd527a2709a588fdf2eb8
> PROPOSED-BY: frontend-designer · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=frontend-designer | implementer=frontend-designer | reviewer=nextjs-reviewer
Proposed By: frontend-designer

## BACKGROUND

**Problem.** With nothing public, the Shared filter shows the generic `No matches` / `Nothing matches these filters.` with a `Clear filters` button.

**Why it matters.** `Nothing is public` answers a security question and should reassure the operator. The generic filtered-empty render reads like a search that failed, so he cannot tell he received an answer (holdout scenario: nothing public produces an explicit statement, not a blank list).

**Current.** Observed at HEAD 91c34a0af. LibraryScreen.tsx:96-99 treats only the chip-less, q-less zero as the empty archive; LibraryScreen.tsx:133-145 routes every other empty view to `no-matches`. EmptyState.tsx has six variants and none states that nothing is public.

**Desired.** An online, Shared-only, zero-row result renders EmptyState `nothing-public`: `Nothing is public` / `No document is shared under your name right now.`, no button. Every other empty view is unchanged.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST add EmptyState variant `nothing-public` with lucide `ShieldCheckIcon`, title `Nothing is public`, description `No document is shared under your name right now.`, and no actionLabel
- MUST: MUST select it in LibraryScreen only when `!offline`, `activeFilters.share` is exactly [`shared`], every other facet is empty, `query` is empty and `documents.length === 0`
- MUST: MUST keep `no-matches` copy and `empty-archive` selection byte-for-byte for every other case
- MUST: MUST add a `Nothing Public` story to EmptyState.stories.tsx
- MUST: MUST write the spec first and capture its RED under `.tmp/DESIGN13-003/cycle-1/red/`
- NEVER: NEVER render `nothing-public` while offline, while a q is set, or while any other chip is set
- NEVER: NEVER give the variant an action button
- NEVER: NEVER touch LibraryScreen's props, the Show more control, the offline banner branch or `bareEmptyArchive`
- NEVER: NEVER edit components/ui/empty.tsx or lib/device-status-copy.ts
- NEVER: NEVER seed, insert or delete from the spec; the empty world comes only from the harness's `E2E_SEED_MODE=empty`
- STRICTLY: STRICTLY the existing EmptyState composition (one CONTENT entry); no new component
- STRICTLY: STRICTLY the gate order: this spec runs only after every search-world step, because holding the empty world re-seeds the database

## SPECIFICATION

**Objective:** When the operator asks the Library what is public and the answer is nothing, state that answer in plain words instead of the generic filtered-empty render.

**Success state:** On the empty world, `/library?share=shared` shows `Nothing is public` / `No document is shared under your name right now.` with no button and no row; `?share=shared&q=zzzz`, `?share=shared&status=published`, `/library` and `?share=unshared` keep their existing states. The spec's 4 ACs pass.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **share_audit_empty_world_held** (cli): The harness's empty run-world held on the SAME private database, after every search-world step (gate step 33): E2E_SEED_MODE=empty, 127.0.0.1:55413/holocron_test_s13_gate, HOLO_DANGEROUS_ALLOW_PROD_DB=1. DECLARED DEVIATION: the holdout scenario seeds 200 documents with none public; the harness's only zero-public world is the empty one
  - the search hold is ended with Ctrl-D (exit 0), then `E2E_SEED_MODE=empty HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm e2e:web --no-playwright --hold` prints the seed report with documents `0` and document_assets `0` (the real seed CLI's `--no-documents` report, harness.mjs:205-209), then the Worker on 127.0.0.1:8788, and holds
  - `"$PG18/psql" "$DATABASE_URL" -Atc "select count(*), count(*) filter (where is_public) from documents"` prints exactly `0|0`
  - the spec's own preflight is SELECT-only and throws by name unless psql reports `0|0`; nothing is inserted, updated or deleted by the spec
- **operator_session_real_form** (ui_flow): The operator signed in through the REAL /sign-in form; the cookie is minted by BetterAuth into real D1
  - `signIn(page)` from packages/web/e2e/sprint-10/library-world.ts drives `[data-testid="sign-in-form"]` and lands on /chats
  - the only legal storageState is the empty form `{ cookies: [], origins: [] }`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — the Shared filter with nothing public states it in words, with no action and no generic no-matches copy

**GIVEN** the empty world is held (psql `0|0`) and the operator is signed in at 1440x1000  
**WHEN** the operator opens `/library?share=shared`  
**THEN** `[data-testid="empty-state-nothing-public"]` renders the title `Nothing is public` and the sentence `No document is shared under your name right now.`, holds `0` buttons, `0` `[data-testid="library-row"]` render, `[data-testid="library-clear-filters"]` is present, and neither `No matches` nor `Nothing matches these filters.` appears

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts` |
| Test function | `DESIGN13-003 AC-1 the Shared filter with nothing public states it in words, with no action and no generic no-matches copy` |
| Tier | `e2e` |
| Verification service | real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (empty world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts --project=chromium --grep "DESIGN13-003 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (empty world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate
- **negative control** — would fail if:
  - LibraryScreen still routes every chip-filtered empty view to `no-matches`, so `[data-testid="empty-state-nothing-public"]` never renders (today's LibraryScreen.tsx:133-145)
  - the statement is a static element rendered on every empty view, so it also appears for `?share=shared&q=zzzz` (AC-2) or the bare archive (AC-4)
  - the variant carries a `Clear filters` button, making the answer look like an error state
  - the page shows a spinner or a blank panel indistinguishable from loading
- **evidence**: screenshot (capture required: True)
- **case 1** — start `share_audit_empty_world_held` · actor: user
  - step: run the SELECT-only preflight: psql `select count(*), count(*) filter (where is_public) from documents` prints `0|0`
  - step: `signIn(page)`, then `page.goto('/library?share=shared')` at 1440x1000
  - step: read `[data-testid="empty-state-nothing-public"]`'s count, its `[data-slot="empty-title"]` and `[data-slot="empty-description"]` innerText (or its heading and paragraph text), and the count of `button` inside it
  - step: count `[data-testid="library-row"]`, `[data-testid="library-clear-filters"]`, and page text matches for `No matches` and `Nothing matches these filters.`
  - step: capture a window screenshot to `.tmp/DESIGN13-003/cycle-N/green/nothing-public.png`
  - must_observe: exactly `1` `[data-testid="empty-state-nothing-public"]`
  - must_observe: its title reads exactly `Nothing is public`
  - must_observe: its description reads exactly `No document is shared under your name right now.`
  - must_observe: `1` `[data-testid="library-clear-filters"]` (the way back lives in the FilterBar)
  - must_not_observe: `0` `[data-testid="empty-state-nothing-public"]` (the RED signature)
  - must_not_observe: any `button` inside the nothing-public empty state
  - must_not_observe: the text `No matches` or `Nothing matches these filters.` anywhere on the page
  - must_not_observe: `1` or more `[data-testid="library-row"]`

</details>

### AC-2 — a search under the Shared filter that finds nothing keeps the ordinary no-matches copy

**GIVEN** the empty world is held and the operator is signed in  
**WHEN** the operator opens `/library?share=shared&q=zzzz`  
**THEN** `[data-testid="empty-state-no-matches"]` renders with the sentence `Nothing matched "zzzz" with these filters.` and `0` `[data-testid="empty-state-nothing-public"]`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts` |
| Test function | `DESIGN13-003 AC-2 a search under the Shared filter that finds nothing keeps the ordinary no-matches copy` |
| Tier | `e2e` |
| Verification service | real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (empty world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts --project=chromium --grep "DESIGN13-003 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (empty world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate
- **negative control** — would fail if:
  - the nothing-public branch ignores `q`, so a failed search is reported as a security answer
  - the search path is routed to the nothing-public variant unconditionally (a static branch), so `no-matches` never renders
- **evidence**: stdout (capture required: True)
- **case 1** — start `share_audit_empty_world_held` · actor: user
  - step: `signIn(page)`, `page.goto('/library?share=shared&q=zzzz')`
  - step: count `[data-testid="empty-state-no-matches"]` and `[data-testid="empty-state-nothing-public"]`, and read the no-matches paragraph text
  - must_observe: exactly `1` `[data-testid="empty-state-no-matches"]`
  - must_observe: the paragraph reads exactly `Nothing matched "zzzz" with these filters.`
  - must_not_observe: `1` or more `[data-testid="empty-state-nothing-public"]`
  - must_not_observe: the text `Nothing is public` anywhere on the page

</details>

### AC-3 — another chip beside Shared keeps the ordinary no-matches copy

**GIVEN** the empty world is held and the operator is signed in  
**WHEN** the operator opens `/library?share=shared&status=published`  
**THEN** `[data-testid="empty-state-no-matches"]` renders with `Nothing matches these filters.` and `0` `[data-testid="empty-state-nothing-public"]`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts` |
| Test function | `DESIGN13-003 AC-3 another chip beside Shared keeps the ordinary no-matches copy` |
| Tier | `e2e` |
| Verification service | real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (empty world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts --project=chromium --grep "DESIGN13-003 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (empty world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate
- **negative control** — would fail if:
  - the nothing-public branch checks only the share chip, so any extra chip is misreported as `Nothing is public`
  - the variant is chosen from a static flag instead of the URL chips, so both empty states render or neither does
- **evidence**: stdout (capture required: True)
- **case 1** — start `share_audit_empty_world_held` · actor: user
  - step: `signIn(page)`, `page.goto('/library?share=shared&status=published')`
  - step: count `[data-testid="empty-state-no-matches"]` and `[data-testid="empty-state-nothing-public"]`, and read the no-matches paragraph text
  - must_observe: exactly `1` `[data-testid="empty-state-no-matches"]`
  - must_observe: the paragraph reads exactly `Nothing matches these filters.`
  - must_not_observe: `1` or more `[data-testid="empty-state-nothing-public"]`
  - must_not_observe: the text `Nothing is public` anywhere on the page

</details>

### AC-4 — the bare empty archive and the Unshared filter keep their own states

**GIVEN** the empty world is held and the operator is signed in  
**WHEN** the operator opens `/library`, then `/library?share=unshared`  
**THEN** `/library` renders `[data-testid="empty-state-empty-archive"]` titled `The archive is empty`; `/library?share=unshared` renders `[data-testid="empty-state-no-matches"]`; neither renders `[data-testid="empty-state-nothing-public"]`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts` |
| Test function | `DESIGN13-003 AC-4 the bare empty archive and the Unshared filter keep their own states` |
| Tier | `e2e` |
| Verification service | real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (empty world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts --project=chromium --grep "DESIGN13-003 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (empty world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate
- **negative control** — would fail if:
  - the nothing-public branch is placed before `bareEmptyArchive`, so the empty archive reads `Nothing is public`
  - the branch keys on any share value, so `share=unshared` reads `Nothing is public`
- **evidence**: stdout (capture required: True)
- **case 1** — start `share_audit_empty_world_held` · actor: user
  - step: `signIn(page)`, `page.goto('/library')`, read `[data-testid="empty-state-empty-archive"]` and its title, count `[data-testid="empty-state-nothing-public"]`
  - step: `page.goto('/library?share=unshared')`, count `[data-testid="empty-state-no-matches"]` and `[data-testid="empty-state-nothing-public"]`
  - must_observe: `/library`: exactly `1` `[data-testid="empty-state-empty-archive"]` whose title reads `The archive is empty`
  - must_observe: `/library?share=unshared`: exactly `1` `[data-testid="empty-state-no-matches"]`
  - must_not_observe: `1` or more `[data-testid="empty-state-nothing-public"]` on either route
  - must_not_observe: the empty-archive state rendering while a chip is set

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | `[data-testid="empty-state-nothing-public"]` renders on /library?share=shared when psql reports 0 public documents. | AC-1 | e2e | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts --project=chromium --grep "DESIGN13-003 AC-1"` |
| TC-2 | `[data-testid="empty-state-no-matches"]` renders on /library?share=shared&q=zzzz when the archive is empty. | AC-2 | e2e | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts --project=chromium --grep "DESIGN13-003 AC-2"` |
| TC-3 | `[data-testid="empty-state-no-matches"]` renders on /library?share=shared&status=published when the archive is empty. | AC-3 | e2e | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts --project=chromium --grep "DESIGN13-003 AC-3"` |
| TC-4 | `[data-testid="empty-state-empty-archive"]` renders on /library when no chip and no q are set. | AC-4 | e2e | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts --project=chromium --grep "DESIGN13-003 AC-4"` |

## READING LIST (canonical pattern first)

- `packages/web/components/screens/LibraryScreen.tsx` :56-60, 96-99, 133-145 — activeFilters/hasChips/query, bareEmptyArchive and the no-matches branch this task splits (line numbers before LIB13-001)
- `packages/web/components/molecules/EmptyState.tsx` :20-90 — the variant union and CONTENT map; one entry is added
- `packages/web/components/molecules/EmptyState.stories.tsx` :1-40 — story shape to extend
- `scripts/lib/e2e-web/harness.mjs` :90-100, 205-209, 284-301 — E2E_SEED_MODE=empty and its seed expectation
- `packages/web/e2e/sprint-10/library-world.ts` :150-176, 525-560 — signIn, psqlRows, pgCount to reuse

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/components/molecules/EmptyState.tsx (MODIFY)
- packages/web/components/molecules/EmptyState.stories.tsx (MODIFY)
- packages/web/components/screens/LibraryScreen.tsx (MODIFY)
- packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts (NEW)
- .tmp/DESIGN13-003/** (NEW)

**WRITE-PROHIBITED**

- LibraryScreen.tsx outside the empty-render branch - LIB13-001 (props, Show more)
- packages/web/components/library/** and packages/web/app/(app)/library/** - LIB13-001, LIB13-002, BFF13-002
- packages/web/components/molecules/FilterBar.tsx - DESIGN13-002
- packages/web/components/molecules/ShareStatePip.tsx and packages/web/components/organisms/LibraryRow.tsx - DESIGN13-001
- packages/web/components/molecules/DeviceUnreachableBanner.tsx and packages/web/lib/device-status-copy.ts - the offline surface is untouched
- packages/web/components/ui/** - Open Code primitives are never edited
- packages/web/playwright.config.ts and packages/web/e2e/sprint-13/share-audit-world.ts - E2E13-001
- scripts/lib/e2e-web/** and packages/platform/** - no seed change (R5)
- .spec/e2e-policy/** - no amendment; library-row, library-clear-filters and empty-state-empty-archive are already governed targets

**SUPERSEDES** (existing test-like files this task modifies)

- packages/web/components/molecules/EmptyState.stories.tsx

## CAPABILITY CHAIN

- **touches**: CAP-BFF-04
- **provide**: EmptyState variant `nothing-public` ([data-testid="empty-state-nothing-public"]) rendered by LibraryScreen for an online, share=shared-only, zero-row result
- **consume**: LibraryScreen's URL-derived activeFilters/query (LibraryScreen.tsx:56-59), as reshaped by LIB13-001
- **consume**: the empty run-world (E2E_SEED_MODE=empty, harness.mjs:205-209)
- **boundary_contract**: `nothing-public` is chosen ONLY when: online, the share chip is exactly `shared`, no other chip, no q, and zero rows; every other empty view is byte-for-byte unchanged
- **boundary_contract**: the offline branch and `bareEmptyArchive` are untouched, so a sleeping device can never show `Nothing is public`
- **boundary_contract**: the statement carries no action button; FilterBar's existing `Clear filters` is the way back
- **boundary_contract**: LibraryScreen edits are confined to the empty-render branch; LIB13-001 owns the props and Show more

## DESIGN / CODE PATTERN

**References**

- .spec/scenarios/UC-SHARE-02/nothing-public-produces-an-explicit-statement-not-a-blank-list.scenario.md
- .spec/prds/web-client/07-uc-share.md (UC-SHARE-02 AC-2)
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md (A screen is one route owning every one of its declared states)
- .spec/prds/web-client/tasks/sprint-13-what-is-public-under-his-name-is-answerable-by-scanning/SPRINT.md (gate steps 33, 34)

**Interaction notes**

- COPY: title `Nothing is public`, description `No document is shared under your name right now.`. It is an answer, so it carries no button; `Clear filters` in the FilterBar is already on screen.
- ICON: lucide `ShieldCheckIcon`, the reassuring counterpart of `withdrawn`'s ShareIcon; the same `EmptyMedia variant="icon"` treatment as every other variant.
- BRANCH: compute `const nothingPublic = !offline && documents.length === 0 && !query && activeFilters.share.length === 1 && activeFilters.share[0] === 'shared' && FACET_KEYS.every(k => k === 'share' || activeFilters[k].length === 0)` and render it before the existing no-matches branch, which gains `&& !nothingPublic`.
- WORLD: the spec runs on the empty world (psql `0|0`); holding it re-seeds the gate database, so it is ordered after every search-world step (gate step 33).
- OUT OF SCOPE: the `0 public` summary gate step 33 also shows is LIB13-002's; this spec does not assert it, so it does not depend on LIB13-002.

**Pattern:** One composition, many uses: EmptyState's CONTENT map owns copy and icon per variant, and the screen picks a variant from URL-derived state (LibraryScreen's existing bareEmptyArchive vs no-matches split).

**Pattern source:** `packages/web/components/molecules/EmptyState.tsx:44-90; packages/web/components/screens/LibraryScreen.tsx:96-145`

**Anti-pattern:** A new component or route for the audit-empty state; a Clear filters button in the variant; selecting it whenever `share=shared` regardless of q/chips/offline; editing the offline banner branch; seeding zero-public data from the spec.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing test FIRST and capture its RED output under `.tmp/DESIGN13-003/cycle-1/red/`, then the minimum code to turn it GREEN, then refactor. Never write implementation before its RED is on disk. This task runs in wave C after LIB13-001 has reshaped LibraryScreen's props; rebase onto it and edit only the empty-render branch. The spec needs the empty world, which re-seeds the gate database: end any search hold first, and never run this spec while another lane needs the search world.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (before any product edit) | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts --project=chromium --grep "DESIGN13-003 AC-1"` | fails with `0` `[data-testid="empty-state-nothing-public"]` (the page shows `No matches`); output under .tmp/DESIGN13-003/cycle-1/red/ |
| GREEN (lane, on the empty hold) | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts --project=chromium` | exit 0 and `4 passed` |
| world is the empty one | `"$PG18/psql" "$DATABASE_URL" -Atc "select count(*), count(*) filter (where is_public) from documents"` | exactly `0|0` |
| governed surface policy | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` | exit 0 |
| Storybook build | `cd packages/web && pnpm sandbox:capture` | exit 0 |
| lint + typecheck + boundaries (web) | `pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error components/molecules/EmptyState.tsx components/molecules/EmptyState.stories.tsx components/screens/LibraryScreen.tsx e2e/sprint-13/design13-003-nothing-public-statement.spec.ts && pnpm --filter @holocron/web typecheck && pnpm --filter @holocron/web fallow:boundaries` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED, and the LibraryScreen.tsx hunk touches only the empty-render branch |

## AGENT ASSIGNMENT

- planner `frontend-designer` / implementer `frontend-designer` / reviewer `nextjs-reviewer`
- Rationale: An EmptyState variant (copy, icon, no-action rule) and the one branch that selects it are design-system work on an existing composition; frontend-designer owns it under the declared Web design suite, reviewed by nextjs-reviewer.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/DESIGN13-003/cycle-N/`
- Every verification gate above run and its output captured
- No stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- Every AC proven against REAL services, with its negative control demonstrably failing the stated way
- Every `verify` command selects this task's own test file
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED
- No contradiction with any settled sprint ruling in `SPRINT.md`'s Deferred section or CONTEXT §9 (R1-R8)
- The LibraryScreen diff is confined to the empty-render branch; offline and bareEmptyArchive lines are unchanged
- The nothing-public variant has no actionLabel

## DEPENDENCIES

- Depends on: LIB12-001, LIB13-001
- Blocks: EDGE13-001

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/nextjs-rules/README.md
- ~/Projects/brain/docs/nextjs-testing-rules/README.md
- ~/Projects/brain/docs/REACT-RULES.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

The holdout 'sleeping device' case is covered structurally, not by a stopped-device test: the new branch requires `!offline`, and the offline banner branch is byte-unchanged (reviewed by diff). The `0 public` on the Shared pill in gate step 33 comes from LIB13-002 and is not asserted here. DECLARED DEVIATION: the holdout seeds 200 documents with none public; this task proves the statement on the harness's empty world. Gate steps 33 and 34 exercise this task. SUPERSEDES (flow-closure repair R1, rule 4): this task modifies the existing `packages/web/components/molecules/EmptyState.stories.tsx`, so it is listed in top-level `supersedes`; the stories only gain new states and keep every existing story id. WRITE SCOPE (repair R1, rule 3): the LibraryScreen.tsx entry is annotated plain `(MODIFY)`; the edit is still confined to the empty-render branch (today lines ~130-143), and LIB13-001 owns the props and Show more (see WRITE-PROHIBITED). human_test_hook: nothing-public-stated-plainly

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version":"1","task_id":"DESIGN13-003","tdd_mode":"red_first","verification_policy":{"requires_tests":true,"requires_red_evidence":true,"requires_seeded_evidence":true},"fixtures":{"share_audit_empty_world_held":{"description":"The harness's empty run-world held on the SAME private database, after every search-world step (gate step 33): E2E_SEED_MODE=empty, 127.0.0.1:55413/holocron_test_s13_gate, HOLO_DANGEROUS_ALLOW_PROD_DB=1. DECLARED DEVIATION: the holdout scenario seeds 200 documents with none public; the harness's only zero-public world is the empty one","seed_method":"cli","records":["the search hold is ended with Ctrl-D (exit 0), then `E2E_SEED_MODE=empty HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm e2e:web --no-playwright --hold` prints the seed report with documents `0` and document_assets `0` (the real seed CLI's `--no-documents` report, harness.mjs:205-209), then the Worker on 127.0.0.1:8788, and holds","`\"$PG18/psql\" \"$DATABASE_URL\" -Atc \"select count(*), count(*) filter (where is_public) from documents\"` prints exactly `0|0`","the spec's own preflight is SELECT-only and throws by name unless psql reports `0|0`; nothing is inserted, updated or deleted by the spec"]},"operator_session_real_form":{"description":"The operator signed in through the REAL /sign-in form; the cookie is minted by BetterAuth into real D1","seed_method":"ui_flow","records":["`signIn(page)` from packages/web/e2e/sprint-10/library-world.ts drives `[data-testid=\"sign-in-form\"]` and lands on /chats","the only legal storageState is the empty form `{ cookies: [], origins: [] }`"]}},"requirements":[{"id":"AC-1","type":"acceptance_criterion","primary":true,"description":"GIVEN the empty world is held (psql `0|0`) and the operator is signed in at 1440x1000 WHEN the operator opens `/library?share=shared` THEN `[data-testid=\"empty-state-nothing-public\"]` renders the title `Nothing is public` and the sentence `No document is shared under your name right now.`, holds `0` buttons, `0` `[data-testid=\"library-row\"]` render, `[data-testid=\"library-clear-filters\"]` is present, and neither `No matches` nor `Nothing matches these filters.` appears","flow_ref":null,"test_file":"packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts","test_function":"DESIGN13-003 AC-1 the Shared filter with nothing public states it in words, with no action and no generic no-matches copy","verify":"E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts --project=chromium --grep \"DESIGN13-003 AC-1\"","test_tier":"e2e","verification_service":"real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (empty world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate","unit_test_justified":null,"surface_policy":".spec/e2e-policy/operator-shell-surface.json","scenario":{"primary":true,"tier":"visible","test_tier":"e2e","verification_service":"real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (empty world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate","topology":"single-node","negative_control":{"would_fail_if":["LibraryScreen still routes every chip-filtered empty view to `no-matches`, so `[data-testid=\"empty-state-nothing-public\"]` never renders (today's LibraryScreen.tsx:133-145)","the statement is a static element rendered on every empty view, so it also appears for `?share=shared&q=zzzz` (AC-2) or the bare archive (AC-4)","the variant carries a `Clear filters` button, making the answer look like an error state","the page shows a spinner or a blank panel indistinguishable from loading"]},"evidence":{"artifact_type":"screenshot","required_capture":true},"cases":[{"start_ref":"share_audit_empty_world_held","action":{"actor":"user","steps":["run the SELECT-only preflight: psql `select count(*), count(*) filter (where is_public) from documents` prints `0|0`","`signIn(page)`, then `page.goto('/library?share=shared')` at 1440x1000","read `[data-testid=\"empty-state-nothing-public\"]`'s count, its `[data-slot=\"empty-title\"]` and `[data-slot=\"empty-description\"]` innerText (or its heading and paragraph text), and the count of `button` inside it","count `[data-testid=\"library-row\"]`, `[data-testid=\"library-clear-filters\"]`, and page text matches for `No matches` and `Nothing matches these filters.`","capture a window screenshot to `.tmp/DESIGN13-003/cycle-N/green/nothing-public.png`"]},"end_state":{"must_observe":["exactly `1` `[data-testid=\"empty-state-nothing-public\"]`","its title reads exactly `Nothing is public`","its description reads exactly `No document is shared under your name right now.`","`1` `[data-testid=\"library-clear-filters\"]` (the way back lives in the FilterBar)"],"must_not_observe":["`0` `[data-testid=\"empty-state-nothing-public\"]` (the RED signature)","any `button` inside the nothing-public empty state","the text `No matches` or `Nothing matches these filters.` anywhere on the page","`1` or more `[data-testid=\"library-row\"]`"]}}]},"maps_to_ac":null},{"id":"AC-2","type":"acceptance_criterion","primary":false,"description":"GIVEN the empty world is held and the operator is signed in WHEN the operator opens `/library?share=shared&q=zzzz` THEN `[data-testid=\"empty-state-no-matches\"]` renders with the sentence `Nothing matched \"zzzz\" with these filters.` and `0` `[data-testid=\"empty-state-nothing-public\"]`","flow_ref":null,"test_file":"packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts","test_function":"DESIGN13-003 AC-2 a search under the Shared filter that finds nothing keeps the ordinary no-matches copy","verify":"E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts --project=chromium --grep \"DESIGN13-003 AC-2\"","test_tier":"e2e","verification_service":"real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (empty world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate","unit_test_justified":null,"surface_policy":".spec/e2e-policy/operator-shell-surface.json","scenario":{"primary":false,"tier":"visible","test_tier":"e2e","verification_service":"real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (empty world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate","topology":"single-node","negative_control":{"would_fail_if":["the nothing-public branch ignores `q`, so a failed search is reported as a security answer","the search path is routed to the nothing-public variant unconditionally (a static branch), so `no-matches` never renders"]},"evidence":{"artifact_type":"stdout","required_capture":true},"cases":[{"start_ref":"share_audit_empty_world_held","action":{"actor":"user","steps":["`signIn(page)`, `page.goto('/library?share=shared&q=zzzz')`","count `[data-testid=\"empty-state-no-matches\"]` and `[data-testid=\"empty-state-nothing-public\"]`, and read the no-matches paragraph text"]},"end_state":{"must_observe":["exactly `1` `[data-testid=\"empty-state-no-matches\"]`","the paragraph reads exactly `Nothing matched \"zzzz\" with these filters.`"],"must_not_observe":["`1` or more `[data-testid=\"empty-state-nothing-public\"]`","the text `Nothing is public` anywhere on the page"]}}]},"maps_to_ac":null},{"id":"AC-3","type":"acceptance_criterion","primary":false,"description":"GIVEN the empty world is held and the operator is signed in WHEN the operator opens `/library?share=shared&status=published` THEN `[data-testid=\"empty-state-no-matches\"]` renders with `Nothing matches these filters.` and `0` `[data-testid=\"empty-state-nothing-public\"]`","flow_ref":null,"test_file":"packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts","test_function":"DESIGN13-003 AC-3 another chip beside Shared keeps the ordinary no-matches copy","verify":"E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts --project=chromium --grep \"DESIGN13-003 AC-3\"","test_tier":"e2e","verification_service":"real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (empty world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate","unit_test_justified":null,"surface_policy":".spec/e2e-policy/operator-shell-surface.json","scenario":{"primary":false,"tier":"visible","test_tier":"e2e","verification_service":"real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (empty world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate","topology":"single-node","negative_control":{"would_fail_if":["the nothing-public branch checks only the share chip, so any extra chip is misreported as `Nothing is public`","the variant is chosen from a static flag instead of the URL chips, so both empty states render or neither does"]},"evidence":{"artifact_type":"stdout","required_capture":true},"cases":[{"start_ref":"share_audit_empty_world_held","action":{"actor":"user","steps":["`signIn(page)`, `page.goto('/library?share=shared&status=published')`","count `[data-testid=\"empty-state-no-matches\"]` and `[data-testid=\"empty-state-nothing-public\"]`, and read the no-matches paragraph text"]},"end_state":{"must_observe":["exactly `1` `[data-testid=\"empty-state-no-matches\"]`","the paragraph reads exactly `Nothing matches these filters.`"],"must_not_observe":["`1` or more `[data-testid=\"empty-state-nothing-public\"]`","the text `Nothing is public` anywhere on the page"]}}]},"maps_to_ac":null},{"id":"AC-4","type":"acceptance_criterion","primary":false,"description":"GIVEN the empty world is held and the operator is signed in WHEN the operator opens `/library`, then `/library?share=unshared` THEN `/library` renders `[data-testid=\"empty-state-empty-archive\"]` titled `The archive is empty`; `/library?share=unshared` renders `[data-testid=\"empty-state-no-matches\"]`; neither renders `[data-testid=\"empty-state-nothing-public\"]`","flow_ref":null,"test_file":"packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts","test_function":"DESIGN13-003 AC-4 the bare empty archive and the Unshared filter keep their own states","verify":"E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts --project=chromium --grep \"DESIGN13-003 AC-4\"","test_tier":"e2e","verification_service":"real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (empty world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate","unit_test_justified":null,"surface_policy":".spec/e2e-policy/operator-shell-surface.json","scenario":{"primary":false,"tier":"visible","test_tier":"e2e","verification_service":"real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (empty world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate","topology":"single-node","negative_control":{"would_fail_if":["the nothing-public branch is placed before `bareEmptyArchive`, so the empty archive reads `Nothing is public`","the branch keys on any share value, so `share=unshared` reads `Nothing is public`"]},"evidence":{"artifact_type":"stdout","required_capture":true},"cases":[{"start_ref":"share_audit_empty_world_held","action":{"actor":"user","steps":["`signIn(page)`, `page.goto('/library')`, read `[data-testid=\"empty-state-empty-archive\"]` and its title, count `[data-testid=\"empty-state-nothing-public\"]`","`page.goto('/library?share=unshared')`, count `[data-testid=\"empty-state-no-matches\"]` and `[data-testid=\"empty-state-nothing-public\"]`"]},"end_state":{"must_observe":["`/library`: exactly `1` `[data-testid=\"empty-state-empty-archive\"]` whose title reads `The archive is empty`","`/library?share=unshared`: exactly `1` `[data-testid=\"empty-state-no-matches\"]`"],"must_not_observe":["`1` or more `[data-testid=\"empty-state-nothing-public\"]` on either route","the empty-archive state rendering while a chip is set"]}}]},"maps_to_ac":null},{"id":"TC-1","type":"test_criterion","description":"`[data-testid=\"empty-state-nothing-public\"]` renders on /library?share=shared when psql reports 0 public documents.","maps_to_ac":"AC-1","verify":"E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts --project=chromium --grep \"DESIGN13-003 AC-1\""},{"id":"TC-2","type":"test_criterion","description":"`[data-testid=\"empty-state-no-matches\"]` renders on /library?share=shared&q=zzzz when the archive is empty.","maps_to_ac":"AC-2","verify":"E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts --project=chromium --grep \"DESIGN13-003 AC-2\""},{"id":"TC-3","type":"test_criterion","description":"`[data-testid=\"empty-state-no-matches\"]` renders on /library?share=shared&status=published when the archive is empty.","maps_to_ac":"AC-3","verify":"E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts --project=chromium --grep \"DESIGN13-003 AC-3\""},{"id":"TC-4","type":"test_criterion","description":"`[data-testid=\"empty-state-empty-archive\"]` renders on /library when no chip and no q are set.","maps_to_ac":"AC-4","verify":"E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts --project=chromium --grep \"DESIGN13-003 AC-4\""}]}
-->

## Handoff

```json
{
  "task": "DESIGN13-003",
  "commit_sha": "f6ecbe18f77a1a7ab78dd527a2709a588fdf2eb8",
  "done": "EmptyState gained the `nothing-public` variant (ShieldCheckIcon, title `Nothing is public`, description `No document is shared under your name right now.`, no actionLabel) with its `Nothing Public` story (EmptyState.tsx:79-84, EmptyState.stories.tsx:43-48), and LibraryScreen selects it only for an online, share=['shared']-only, q-less, zero-row view with the no-matches branch gated by `!nothingPublic` (LibraryScreen.tsx:121-129, 177, 181) — merged to main as 199515f3 with the 4-AC chromium spec (packages/web/e2e/sprint-13/design13-003-nothing-public-statement.spec.ts) proven RED-first on the held empty world and every evidence gate (per-AC red/green logs, screenshot, surface policy, storybook build, biome, typecheck, boundaries) under .tmp/DESIGN13-003/cycle-1/.",
  "deviations": [
    "AC-1's must_not_observe 'the text `No matches` ... anywhere on the page' (and AC-2/AC-3's `Nothing is public` nowhere) is asserted as a zero count of the owning EmptyState component instead of a page-wide text scan, because the governed surface policy bans generic-root (body/html/main/document/*) success oracles and the checker rejected the literal implementation with GENERIC_ROOT_ORACLE; the component-count form is equivalent since each string is copy only one variant owns, and the reviewer approved the committed spec.",
    "The committed spec's lines after the failure point differ from the captured RED log (design13-003-nothing-public-statement.spec.ts:106 in red/ac1-red.log) because the policy-forced oracle rewrite and biome `--write` formatting happened after RED; the failing assertion itself is byte-identical, and green evidence was re-captured after formatting so the committed bytes are the tested bytes."
  ],
  "concerns": [
    "The `nothingPublic` predicate keys on `documents.length === 0` alone, not `totalCount` (the task's DESIGN/CODE PATTERN pins exactly this boolean), so if the device's share=shared query ever dropped rows the device still counts as public (filtered result 0 while totalCount > 0), the screen would render a false security assurance — bareEmptyArchive requires both counts, this branch deliberately does not, and I implemented the contract as written but would watch any device-side filter regression that makes the statement lie.",
    "The statement renders from URL chips with no server corroboration in the client (the screen never fetches), so its truthfulness is wholly delegated to the BFF/device filtering chain — the e2e spec pins the empty world (psql 0|0), which is what makes AC-1 meaningful, so future edits that loosen the spec's fail-closed preflight would silently weaken the guarantee."
  ],
  "findings": [
    "A fresh sprint-13 worktree's first harness hold dies at the operator credential bootstrap (POST /api/auth/sign-up/email answers HTTP 500, harness exit 5) because the worktree-local D1 is un-migrated — `npx wrangler d1 migrations apply DB --local` from packages/web (9 commands, 0001_auth_tables.sql) fixes it; the task file never mentions this bootstrap and every fresh-worktree lane in this sprint will hit it.",
    "The private gate database now rests in the EMPTY world (psql reads 0|0 on 127.0.0.1:55413/holocron_test_s13_gate, verified after the hold was stopped), because holding E2E_SEED_MODE=empty re-seeds it with --reset --no-documents — any lane needing the search world (200/26/174) must re-seed before its first step.",
    "No search-world hold was running when I booted (the DB merely rested at 200|26), so the task's gate-order rule ('end any search hold first') was satisfied trivially; the lock conflict to actually watch is a sibling LIVE hold, which exits 4 on the advisory lock.",
    "`--hold` exits on stdin EOF, so the reliable background pattern is `tail -f /dev/null | pnpm e2e:web --no-playwright --hold`, and `pkill -TERM -f scripts/e2e-web.mjs` stops it cleanly, releasing the advisory lock and all owned descendants (verified: worker and origin ports free after each stop).",
    "In this worktree packages/web/node_modules/.bin carries no biome binary; the working 2.4.12 lives at the root store node_modules/@biomejs/biome/bin/biome, and `pnpm --filter @holocron/web exec biome` resolves it correctly — I verified the version before trusting the lint gate, per the sprint's standing warning about a broken bun-global biome printing ESLint JSON garbage.",
    "Biome `check --write` reformatted 2 of the 4 touched files during the gate run itself (a FACET_KEYS callback wrap in LibraryScreen.tsx and line wraps in the spec), which is why the green evidence was captured twice — once before and once after formatting."
  ],
  "scope_impact": [],
  "feedback": [
    "The verify commands in the task file worked exactly as written, including the gated playwright invocations and the reconciled surface-check argv — no command needed repair.",
    "AC-1's page-wide negative text observations ('neither `No matches` nor `Nothing matches these filters.` appears') are unimplementable literally under the governed surface policy's generic-root ban; future task files should phrase page-wide negatives as component-count negatives (or the policy should sanction a page root), so implementers don't have to invent the equivalence mid-lane.",
    "The task's environment assumptions should state the fresh-worktree bootstrap explicitly (node_modules symlink farm plus `wrangler d1 migrations apply DB --local` before the first hold), since the resulting auth-bootstrap 500 looks like a product failure but is pure environment setup.",
    "The boundary contract's 'zero rows' reads as documents.length in one place and could be misread as a world-level count in another; naming the exact expression (`documents.length === 0`, not totalCount) in the boundary_contract bullet, not only in DESIGN/CODE PATTERN, would spare the next task this ambiguity."
  ]
}
```
