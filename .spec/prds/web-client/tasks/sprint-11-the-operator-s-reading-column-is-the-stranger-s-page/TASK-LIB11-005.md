# LIB11-005 — Sprint-11 gate lane, flow 2: in document 18's reading column the one stored citation renders with its source title and absolute href and is followed, the 14 heading ids equal /d/share-e2e-long's, the Latency under batch load anchor lands, copies its link and reopens there, and the long column matches the public band; sealed RED

> Sprint: [`sprint-11-the-operator-s-reading-column-is-the-stranger-s-page`](./SPRINT.md) · Sequence: 11 · Wave: E
> AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: ae631e29a31248dffb98f2d7092101c5396daa89
> PROPOSED-BY: nextjs-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 (2026-09-18) · validate_scenario zero violations · projection invariant PASS · rubric 115/115

AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

## BACKGROUND

Author the flow-2 spec to its human-flows desc, carrying the declared deviations (6 citations → the seed's 1; the arXiv target → the stored example.com source_url). Records H1-H3 must match gate steps 41-43 byte for byte and the screenshot lands at the step-44 path. Verify run_flow green twice, the governed surface and coldboot checkers exit 0, and flow 1 still reads `1 passed`.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST take citation, heading and word-count expectations from read-only psql and from the public page at run time, then compare with the pinned numbers.
- MUST: MUST read the clipboard only through a real permission grant and reopen the copied URL in a fresh page of the same signed-in context.
- NEVER: NEVER intercept or stub: no page.route, context.route, addInitScript, addCookies or storageState cookies; the followed citation is observed with page.waitForRequest only.
- STRICTLY: STRICTLY the locked binding: the test title is the flow id, the verify is the human-flows.json run_cmd byte for byte, and records H1-H3 equal gate steps 41-43 byte for byte.

## SPECIFICATION

**Objective:** Deliver the sprint's flow-2 gate lane: one replayable, gated browser proof that citations and heading anchors work inside the operator's own view with the public page's slugs and a working copy-link, checked against Postgres, with a sealed RED.

**Success state:** The locked run_cmd prints `1 passed` twice through run_flow.py (all four PASS fields true); gate steps 40-44 hold; the red.log sits at its locked path naming the missing row link or reading column; both governed checkers exit 0; flow 1 still prints `1 passed`.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **default_world_held_stack** (cli): The gate's held default world: the unchanged `E2E_SEED_MODE=full` seed (documents=19, document_assets=6) on the private Postgres 18 cluster 127.0.0.1:55411/holocron_nonprod, served by the harness workerd on 127.0.0.1:8788 and the harness origin on 127.0.0.1:14112
  - gate steps 1-2: the private cluster answers `holocron_nonprod:55411` (never the shared 5432 cluster)
  - gate step 3: `(cd packages/web && npx wrangler d1 migrations apply DB --local)` exits 0
  - gate step 4: `E2E_SEED_MODE=full E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `seed gate passed ... (documents=19 document_assets=6)`, `services ready`, then `holding`; harness Gate 6b bootstraps operator@holocron.local
  - gate step 5 psql: `00000000-0000-4000-8000-b0000000000c|Edge Inference Cost Curves|share-e2e-figures|5|3|4` and `00000000-0000-4000-8000-b00000000012|Edge Inference Cost Curves|share-e2e-long|0|0|14`
  - gate step 6 psql: `1|Holocron edge inference benchmark corpus|https://example.com/e2e-long-form-edge-inference-cost-curves`
  - the world comes only from the real `holo seed:e2e --reset` entrypoint the harness runs; specs read Postgres with SELECT only
- **signed_in_operator_browser** (ui_flow): A fresh Chromium context (Desktop Chrome, 1440x1000, 0 cookies) signed in through the real /sign-in form on the held Worker with clipboard-read and clipboard-write granted as real browser permissions
  - sprint-10 library-world.ts `signIn(page)`: `page.goto('/sign-in')`, fill [data-testid="sign-in-form"] with the harness Gate 6b local credential `operator@holocron.local` / `holocron-e2e-operator`, land on /chats
  - the session cookie is minted by BetterAuth into the harness D1; never addCookies, a storageState cookie, page.route or addInitScript
  - `context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://127.0.0.1:8788' })` before any navigation
- **anonymous_public_context** (ui_flow): A second, cookie-less Chromium context at 1440x1000 on the same held Worker
  - `browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 1000 } })` (the only legal storageState form)
  - it opens the real public URL with a relative `page.goto('/d/...')`
  - it opens /d/share-e2e-long
- **empty_world_held_stack** (cli): A wrong world on the same private cluster: the harness booted in sprint-08's empty mode (0 documents)
  - `E2E_SEED_MODE=empty E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `(documents=0 document_assets=0)` (SHELL08-003 mode)
  - after using this fixture, re-hold the default world with gate step 4 before any sprint-11 flow run
- **pre_sprint_overlay** (cli): The pre-sprint product (commit 6163fd2bc) with only this lane's files copied in, served on 127.0.0.1:8788 over a freshly seeded default world on the private cluster
  - the orchestrator provisions a linked checkout at /tmp/s11-red-overlay on 6163fd2bc (18c55dddf and f77ed7469 on top of it carry planning and docs only); the implementer never creates or retires it
  - in the overlay: `pnpm install --frozen-lockfile`, then copy in packages/web/e2e/sprint-11/reading-column-world.ts, packages/web/e2e/sprint-11/reading-column-parity.spec.ts and packages/web/e2e/sprint-11/citations-and-anchors.spec.ts, packages/web/e2e/fixtures/reading-measure.ts and packages/web/playwright.config.ts (DESIGN11-002's E2E_READING_GATED entry)
  - in the overlay once: `(cd packages/web && npx wrangler d1 migrations apply DB --local)` (LIB10-007 finding: D1 state is per checkout)
  - stop the main held stack first (Ctrl-C in its terminal; `lsof -nP -iTCP:8788 -sTCP:LISTEN` prints nothing), then from the overlay: `E2E_SEED_MODE=full E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` with DATABASE_URL=postgres://127.0.0.1:55411/holocron_nonprod
  - the overlay serves today's product: 19 Library rows with data-document-id and plain-text titles, and `This document could not be found.` at every /library/<id>

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — FLOW 2 (core, PRIMARY): in document 18's operator column the one stored citation renders with its source title and absolute href and is followed; the 14 heading ids equal /d/share-e2e-long's; the Latency under batch load anchor lands, copies its section URL and reopens there; and the long column matches the public band

**GIVEN** default_world_held_stack is held, signed_in_operator_browser (with clipboard permissions) is signed in, and anonymous_public_context is open  
**WHEN** the spec runs the locked flow: /library row 2's title link to /library/00000000-0000-4000-8000-b00000000012, citation parity against Postgres and the observed follow, heading-id parity, the anchor click, clipboard read and reopen, the long-column measure, the records and the screenshot  
**THEN** every MUST of the locked flow desc holds and the artifact carries the three records of gate steps 41-43 byte for byte, with the .png at the locked path

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view` |
| Test file | `packages/web/e2e/sprint-11/citations-and-anchors.spec.ts` |
| Test function | `UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view` |
| Tier | `e2e` |
| Verification service | real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411) + real clipboard grant |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --project=chromium --grep "UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411) + real clipboard grant
- **negative control** — would fail if:
  - citations are stripped by the operator renderer (0 anchors against a stored 1) or rendered as inert text with no href or a relative href
  - the two surfaces use different slug functions, so the operator's 14 h2 ids differ from the public page's
  - the anchor is static decoration with no clipboard write bound (empty clipboard, or anything but the section URL)
  - the copied URL does not reopen the section (the heading lands outside the reading pane)
  - the long column is empty or truncated (a word count below the public band's) or the page is today's static stub
  - the lane is stubbed: page.route interception of the citation, an init-script clipboard or injected cookies (banned by the governed policy)
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `default_world_held_stack` · actor: user
  - step: sign in through [data-testid="sign-in-form"] with clipboard permissions granted
  - step: open /library and read row 2 (`nth(1)`) of [data-testid="library-row"]
  - step: click its title link `Edge Inference Cost Curves` (data-document-id `00000000-0000-4000-8000-b00000000012`)
  - step: count .typeset anchors whose href equals a stored citations.source_url for 00000000-0000-4000-8000-b00000000012, on this page and on /d/share-e2e-long in the cookie-less context
  - step: click the operator citation and record the main-frame navigation request with page.waitForRequest
  - must_observe: citations `1` operator, `1` public, `1` Postgres
  - must_observe: anchor text `Holocron edge inference benchmark corpus` on both surfaces
  - must_observe: href `https://example.com/e2e-long-form-edge-inference-cost-curves` on both surfaces
  - must_observe: followed request URL `https://example.com/e2e-long-form-edge-inference-cost-curves`
  - must_observe: the record `"citations": {"operator": 1, "public": 1, "postgres": 1}, "citation_text": "Holocron edge inference benchmark corpus", "citation_href": "https://example.com/e2e-long-form-edge-inference-cost-curves", "followed_request": "https://example.com/e2e-long-form-edge-inference-cost-curves"` exactly once in the artifact
  - must_not_observe: 0 citation anchors for a document that stores 1
  - must_not_observe: a citation rendered as inert text or with a relative href
  - must_not_observe: `This document could not be found.`
- **case 2** — start `default_world_held_stack` · actor: user
  - step: re-open /library/00000000-0000-4000-8000-b00000000012 and read every `.typeset h2` id; read them on /d/share-e2e-long too
  - step: hover the heading `Latency under batch load` and click its `a[aria-label="Link to this section"]`
  - step: read navigator.clipboard.readText()
  - step: open the clipboard URL in a fresh page of the same signed-in context
  - must_observe: `14` h2 ids on each surface and `14` `## ` headings in Postgres, the two id lists identical, the third `latency-under-batch-load`
  - must_observe: page.url() ending `#latency-under-batch-load`
  - must_observe: clipboard exactly `http://127.0.0.1:8788/library/00000000-0000-4000-8000-b00000000012#latency-under-batch-load`
  - must_observe: in the fresh page the heading's top edge inside the reading pane (`reopened_heading_in_view: true`)
  - must_observe: the record `"headings": {"operator": 14, "public": 14, "postgres": 14}, "heading_ids_equal": true, "anchor_slug": "latency-under-batch-load", "public_slug": "latency-under-batch-load", "clipboard": "http://127.0.0.1:8788/library/00000000-0000-4000-8000-b00000000012#latency-under-batch-load", "reopened_heading_in_view": true` exactly once in the artifact
  - must_not_observe: an empty clipboard
  - must_not_observe: a slug that differs between the operator page and the public page
  - must_not_observe: a clipboard URL under /d/ (the public address) or with no fragment
- **case 3** — start `default_world_held_stack` · actor: user
  - step: run collectReadingMeasure on the operator column of document 18 and on /d/share-e2e-long
  - step: write the full-page screenshot and flush the artifact
  - must_observe: band text `25 min · 4,925 words` on both surfaces (`4925` words each)
  - must_observe: operator inkContrast of at least `7`
  - must_observe: chromeHits `0` on both surfaces
  - must_observe: operator characters per line between `45` and `75`
  - must_observe: the record `"word_count": {"operator": 4925, "public": 4925}, "contrast_at_least_7": true, "chrome_hits": {"operator": 0, "public": 0}, "chars_per_line_45_to_75": true` exactly once; a `.png` of more than `0` bytes at the locked path
  - must_not_observe: a word count below 4925 on the operator surface (a truncated column)
  - must_not_observe: an empty artifact file

</details>

### AC-2 — The lane fails closed, naming the remedy, when the held world is not the default seed

**GIVEN** empty_world_held_stack is held on the private cluster instead of the default world  
**WHEN** the locked run_cmd runs  
**THEN** the spec fails before any row click naming `E2E_SEED_MODE=full` and the observed `0` documents; re-holding default_world_held_stack makes the same command pass

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view` |
| Test file | `packages/web/e2e/sprint-11/citations-and-anchors.spec.ts` |
| Test function | `UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view` |
| Tier | `e2e` |
| Verification service | real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411) + real clipboard grant |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --project=chromium --grep "UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411) + real clipboard grant
- **negative control** — would fail if:
  - the world check is removed or is a no-op, so the lane looks for a citation in an empty archive
  - citation parity is a hardcoded constant instead of the Postgres citations rows
  - the spec skips (test.skip) instead of failing on a wrong world
- **evidence**: stdout (capture required: True)
- **case 1** — start `empty_world_held_stack` · actor: cli_user
  - step: run the locked run_cmd
  - must_observe: exit code `1`
  - must_observe: failure text contains `E2E_SEED_MODE=full`
  - must_observe: failure text reports `0` observed documents where `19` are required
  - must_not_observe: `1 passed` on the empty world
  - must_not_observe: 0 tests run (a skip)
  - must_not_observe: a citation click recorded in the artifact
- **case 2** — start `default_world_held_stack` · actor: cli_user
  - step: re-hold the default world (gate step 4)
  - step: run the same run_cmd
  - must_observe: exit code `0`
  - must_observe: summary line `1 passed`
  - must_not_observe: an empty artifact
  - must_not_observe: `No tests found`

</details>

### AC-3 — The locked run_cmd collects exactly the one flow test, and no default collection (chromium or webkit) includes this spec

**GIVEN** playwright.config.ts carries DESIGN11-002's E2E_READING_GATED entry and default_world_held_stack is held  
**WHEN** the spec is listed without the gate variable, then the locked run_cmd runs  
**THEN** without the variable the flow id is listed 0 times on either project; the locked run_cmd runs exactly 1 test and prints `1 passed`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view` |
| Test file | `packages/web/e2e/sprint-11/citations-and-anchors.spec.ts` |
| Test function | `UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view` |
| Tier | `e2e` |
| Verification service | real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411) + real clipboard grant |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --project=chromium --grep "UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411) + real clipboard grant
- **negative control** — would fail if:
  - the spec is not covered by DESIGN11-002's E2E_READING_GATED entry, so a default collection runs it on the webkit iPhone project, which cannot grant clipboard-read
  - the gate variable is ignored (a static exclusion), so the locked run_cmd reports `No tests found`
  - the test title differs from the flow id, so --grep selects 0 tests
- **evidence**: stdout (capture required: True)
- **case 1** — start `-` · actor: cli_user
  - step: run `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --list 2>&1 | grep -c 'UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view' || true`
  - must_observe: grep count `0` for the flow id across both projects without E2E_READING_GATED
  - must_not_observe: the flow id in a default (ungated) listing, on chromium or webkit
- **case 2** — start `default_world_held_stack` · actor: cli_user
  - step: run the locked run_cmd
  - must_observe: Playwright prints `Running 1 test`
  - must_observe: summary line `1 passed`
  - must_not_observe: `No tests found` with the gate variable set
  - must_not_observe: 0 tests run

</details>

### AC-4 — The locked run_cmd fails on the pre-sprint product for the named reason, then passes twice on the sprint product

**GIVEN** pre_sprint_overlay serves the pre-sprint product on 127.0.0.1:8788  
**WHEN** run_flow.py replays the locked run_cmd with --expect red, then twice without it on the sprint tree  
**THEN** the pre-sprint run fails with `@@GATE-EXIT=1@@` at the named locator, sealed at the locked red.log; both sprint-tree runs print PASS

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view` |
| Test file | `packages/web/e2e/sprint-11/citations-and-anchors.spec.ts` |
| Test function | `UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view` |
| Tier | `e2e` |
| Verification service | real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411) + real clipboard grant |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --project=chromium --grep "UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411) + real clipboard grant
- **negative control** — would fail if:
  - the RED is captured with a missing spec or a different command (run_flow's cmd_sha binding rejects it)
  - the RED is captured against a disconnected stack (connection refused) instead of the real pre-sprint product
  - the red.log is hand-edited or static instead of produced by the runner
  - the assertions are loose enough that the pre-sprint stub passes
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `pre_sprint_overlay` · actor: cli_user
  - step: serve the pre-sprint tree on 8788 over the freshly seeded default world
  - step: run `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir <this task's worktree>/.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page --flow UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view --expect red`
  - must_observe: run_flow exit code `0` (the expected failure happened)
  - must_observe: the red.log trailer `@@GATE-EXIT=1@@`
  - must_observe: a named failure: row 2's title link or `[data-testid="document-reading-column"]` on /library/00000000-0000-4000-8000-b00000000012 not found within `15000` ms
  - must_not_observe: a red.log whose failure is a boot, connection or world-check error
  - must_not_observe: `1 passed` against the pre-sprint tree
  - must_not_observe: an empty red.log
- **case 2** — start `default_world_held_stack` · actor: cli_user
  - step: stop the overlay; re-hold the default world from this task's worktree
  - step: run `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir <this task's worktree>/.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page --flow UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view` twice
  - must_observe: both runs print `PASS` with artifact_fresh=True, surface_ok=True, coldboot_ok=True and red_proof_ok=True
  - must_not_observe: the red.log's named failure on the sprint tree
  - must_not_observe: 0 tests run

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | The operator-shell policy (as amended by LIB11-004) governs citations-and-anchors.spec.ts (exit 0), with [data-testid="document-reading-column"] in executable code and no page.route, context.route or addInitScript. | AC-1 | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` |
| TC-2 | The coldboot policy governs citations-and-anchors.spec.ts (exit 0); the spec carries no x-holocron-inner-render or other forbidden seed pattern. | AC-1 | `python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` |
| TC-3 | Each record of gate steps 41-43 occurs exactly once byte for byte, composed by hand and flushed before the late assertions. | AC-1 | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --project=chromium --grep "UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view"` |
| TC-4 | Citation parity is computed from `SELECT count(*), source_title, source_url FROM citations WHERE document_id = '00000000-0000-4000-8000-b00000000012'` at run time, never a constant. | AC-1 | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --project=chromium --grep "UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view"` |
| TC-5 | The clipboard is read only after context.grantPermissions(['clipboard-read', 'clipboard-write']); the reopen uses a fresh page in the same signed-in context. | AC-1 | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --project=chromium --grep "UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view"` |

## READING LIST (canonical pattern first)

- `.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/SPRINT.md` :TESTING-GATE steps 1-6, 36-44; Deferred — the world, the H1-H3 records and the flow-2 deviations
- `.spec/scenarios/UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view.scenario.md` :whole file — the locked scenario and its negative controls
- `.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/human-flows.json` :flow 2 — the MUST list and the five declared deviations
- `packages/web/e2e/sprint-11/reading-column-world.ts` :whole file (LIB11-004) — readReadingWorld, sign-in and psql helpers to import
- `packages/web/e2e/sprint-11/reading-column-parity.spec.ts` :whole file (LIB11-004) — the sibling lane: flush, bounded waits, records
- `packages/web/e2e/heading-anchor-deep-link.spec.ts` :1-40, 113-200 — the public-page anchor pattern and why HeadingAnchor stays zero-JS
- `packages/web/components/screens/DocumentScreen.tsx` :whole file (after LIB11-006) — the operator-only copy listener this spec reads the clipboard from
- `packages/web/lib/heading-slugs.ts` :28-60 — slugifyHeadingText, the one slug function both surfaces use
- `packages/platform/src/db/seed-e2e.ts` :335-349 — document 18's body, headings and citation row

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/web/e2e/sprint-11/citations-and-anchors.spec.ts (NEW)`
- `.tmp/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/e2e-evidence/UC-LIB-03-citations-and-anchors-work-inside-the-operator-s-own-view.json (NEW)`
- `.tmp/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/e2e-evidence/UC-LIB-03-citations-and-anchors-work-inside-the-operator-s-own-view.png (NEW)`
- `.tmp/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/e2e-evidence/UC-LIB-03-citations-and-anchors-work-inside-the-operator-s-own-view.red.log (NEW)`
- `.tmp/LIB11-005/** (NEW)`

**WRITE-PROHIBITED:**

- packages/web/e2e/sprint-11/reading-column-world.ts
- packages/web/playwright.config.ts
- .spec/e2e-policy/**
- packages/web/components/**
- packages/web/app/**
- packages/platform/**

**SUPERSEDES:** —

## CAPABILITY CHAIN

- touches: CAP-EDGE-01
- provides:
  - flow-2 artifact records H1-H3
- consumes:
  - LIB11-004 reading-column-world.ts + policy amendment
  - LIB11-006 copy-anchor
  - DESIGN11-002 collector
  - LIB11-003

**Boundary contracts:**

- records H1-H3 byte-exact to gate steps 41-43
- the followed citation is observed with page.waitForRequest, never page.route or context.route
- clipboard access is a real context permission grant, never an init script
- citation count parity is taken against Postgres citations rows, not a constant
- the RED is sealed on the same pre-sprint overlay; the named failure is the missing document-reading-column target on /library/<doc18>
- ADDED: this spec imports readReadingWorld, the sign-in and the psql helpers from LIB11-004's reading-column-world.ts and never edits it
- ADDED: rows are identified by data-document-id and index (row 2 = document 18), never by title; every wait on a sprint-11 surface is bounded at 15s (LIB10-006 finding)
- ADDED: after the observed citation navigation the spec returns with page.goto('/library/00000000-0000-4000-8000-b00000000012'), never page.goBack, so it never depends on example.com answering
- ADDED: run_flow is invoked with this task's worktree sprint dir so the red.log, evidence store and artifact land inside the worktree (LIB10-006 finding)

## DESIGN / CODE PATTERN

**References:**

- .spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/SPRINT.md (steps 36-44)
- .spec/prds/web-client/11-e2e-testing-criteria.md (T-LIB-011, T-LIB-012)
- packages/web/e2e/sprint-11/reading-column-parity.spec.ts (the sibling lane)

**Interaction notes:**

- ORDER: readReadingWorld (throws naming E2E_SEED_MODE=full) -> grantPermissions -> sign in -> page.goto('/library') -> [data-testid="library-row"].nth(1) must carry data-document-id 00000000-0000-4000-8000-b00000000012 -> its title link click (15s) -> waitForURL 15s -> [data-testid="document-reading-column"] visible 15s -> citation parity on both surfaces -> const req = page.waitForRequest(r => r.isNavigationRequest() && r.frame() === page.mainFrame() && r.url() === sourceUrl); click the anchor; await req -> page.goto('/library/00000000-0000-4000-8000-b00000000012') -> h2 id lists on both surfaces -> hover then click the heading's `a[aria-label="Link to this section"]` -> expect(page).toHaveURL(/#latency-under-batch-load$/) -> heading top edge within the AppShell pane's getBoundingClientRect -> clipboard readText -> context.newPage().goto(clipboard) -> heading in view -> collectReadingMeasure on both -> H1-H3 flush -> screenshot -> late assertions. TRAPS: (1) DocumentBody links external sources in the same tab, so page.waitForRequest sees the navigation; never wait for the destination's load event; (2) the reading pane is AppShell's nested overflow container, so 'in view' is measured against that pane, never window.innerHeight; (3) Chromium grants clipboard access only to a focused page, so bring the page to front before readText; (4) documents 12 and 18 share a title.

**Pattern:** Second gated lane on a shared world helper (LIB10-007 on LIB10-006's library-world.ts)

**Pattern source:** `packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts (sibling-lane shape); packages/web/e2e/sprint-11/reading-column-parity.spec.ts (LIB11-004)`

**Anti-pattern:** Stubbing the citation with page.route; a clipboard read without a permission grant; counting citations against a constant; comparing slugs from one surface only; page.goBack after the external navigation; editing reading-column-world.ts or the policy from this task.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify before changing product code and capture the failure (tdd_mode `red_first`).
2. GREEN: implement within WRITE-ALLOWED only; iterate until every AC's scenario must_observe holds against REAL services and must_not_observe is absent.
3. REFACTOR: keep the boundary contracts; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- **World held (gate steps 1-6)**: `gate steps 1-6 exactly as SPRINT.md writes them` — `(documents=19 document_assets=6)`; the step-6 citation line
- **RED seal (pre-sprint overlay)**: `` with pre_sprint_overlay serving 8788, run `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir <this task's worktree>/.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page --flow UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view --expect red`; then Ctrl-C the overlay and hand it back to the orchestrator `` — exit 0; .tmp/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/e2e-evidence/UC-LIB-03-citations-and-anchors-work-inside-the-operator-s-own-view.red.log exists with `@@GATE-EXIT=1@@` and the named locator failure
- **GREEN twice**: `` re-hold the default world from this worktree, then `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir <this task's worktree>/.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page --flow UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view` twice `` — both print PASS with artifact_fresh=True surface_ok=True coldboot_ok=True red_proof_ok=True
- **Pinned records and screenshot (gate steps 41-44)**: `gate steps 41-44 exactly as SPRINT.md writes them` — `1` three times, then `present`
- **Governed checkers**: `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed && python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` — exit 0
- **Flow 1 still green**: `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --project=chromium --grep "UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str"` — exit 0 and `1 passed`
- **Gated collection**: `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --list 2>&1 | grep -c 'UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view' || true ; E2E_READING_GATED=1 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --project=chromium --list 2>&1 | grep -c 'UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view' || true` — `0` then `1`
- **Typecheck and lint**: `pnpm --filter @holocron/web run typecheck && cd packages/web && ../../node_modules/.bin/biome check e2e/sprint-11/citations-and-anchors.spec.ts` — exit 0
- **scope**: `git diff --name-only` must be a subset of WRITE-ALLOWED

## AGENT ASSIGNMENT

- planner: nextjs-planner · implementer: nextjs-implementer · reviewer: nextjs-reviewer
- rationale: The second Playwright lane on the same world, consuming LIB11-004's helper module (LIB10-007 precedent); it owns the second locked flow.

## EVIDENCE GATES

- requires_tests: True · requires_red_evidence: True · requires_seeded_evidence: True

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe observed; must_not_observe absent.
- Boundary contracts upheld; no stub, mock, or synthetic success on any path.
- Scope: `git diff --name-only` ⊆ WRITE-ALLOWED.

## DEPENDENCIES

- depends_on: LIB11-004, LIB11-006 · blocks: EDGE11-001

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/nextjs-rules/README.md
- ~/Projects/brain/docs/nextjs-testing-rules/README.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

- human_test_hook: citation-and-anchor-work-in-column

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LIB11-005",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "default_world_held_stack": {
   "description": "The gate's held default world: the unchanged `E2E_SEED_MODE=full` seed (documents=19, document_assets=6) on the private Postgres 18 cluster 127.0.0.1:55411/holocron_nonprod, served by the harness workerd on 127.0.0.1:8788 and the harness origin on 127.0.0.1:14112",
   "seed_method": "cli",
   "records": [
    "gate steps 1-2: the private cluster answers `holocron_nonprod:55411` (never the shared 5432 cluster)",
    "gate step 3: `(cd packages/web && npx wrangler d1 migrations apply DB --local)` exits 0",
    "gate step 4: `E2E_SEED_MODE=full E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `seed gate passed ... (documents=19 document_assets=6)`, `services ready`, then `holding`; harness Gate 6b bootstraps operator@holocron.local",
    "gate step 5 psql: `00000000-0000-4000-8000-b0000000000c|Edge Inference Cost Curves|share-e2e-figures|5|3|4` and `00000000-0000-4000-8000-b00000000012|Edge Inference Cost Curves|share-e2e-long|0|0|14`",
    "gate step 6 psql: `1|Holocron edge inference benchmark corpus|https://example.com/e2e-long-form-edge-inference-cost-curves`",
    "the world comes only from the real `holo seed:e2e --reset` entrypoint the harness runs; specs read Postgres with SELECT only"
   ]
  },
  "signed_in_operator_browser": {
   "description": "A fresh Chromium context (Desktop Chrome, 1440x1000, 0 cookies) signed in through the real /sign-in form on the held Worker with clipboard-read and clipboard-write granted as real browser permissions",
   "seed_method": "ui_flow",
   "records": [
    "sprint-10 library-world.ts `signIn(page)`: `page.goto('/sign-in')`, fill [data-testid=\"sign-in-form\"] with the harness Gate 6b local credential `operator@holocron.local` / `holocron-e2e-operator`, land on /chats",
    "the session cookie is minted by BetterAuth into the harness D1; never addCookies, a storageState cookie, page.route or addInitScript",
    "`context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://127.0.0.1:8788' })` before any navigation"
   ]
  },
  "anonymous_public_context": {
   "description": "A second, cookie-less Chromium context at 1440x1000 on the same held Worker",
   "seed_method": "ui_flow",
   "records": [
    "`browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 1000 } })` (the only legal storageState form)",
    "it opens the real public URL with a relative `page.goto('/d/...')`",
    "it opens /d/share-e2e-long"
   ]
  },
  "empty_world_held_stack": {
   "description": "A wrong world on the same private cluster: the harness booted in sprint-08's empty mode (0 documents)",
   "seed_method": "cli",
   "records": [
    "`E2E_SEED_MODE=empty E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `(documents=0 document_assets=0)` (SHELL08-003 mode)",
    "after using this fixture, re-hold the default world with gate step 4 before any sprint-11 flow run"
   ]
  },
  "pre_sprint_overlay": {
   "description": "The pre-sprint product (commit 6163fd2bc) with only this lane's files copied in, served on 127.0.0.1:8788 over a freshly seeded default world on the private cluster",
   "seed_method": "cli",
   "records": [
    "the orchestrator provisions a linked checkout at /tmp/s11-red-overlay on 6163fd2bc (18c55dddf and f77ed7469 on top of it carry planning and docs only); the implementer never creates or retires it",
    "in the overlay: `pnpm install --frozen-lockfile`, then copy in packages/web/e2e/sprint-11/reading-column-world.ts, packages/web/e2e/sprint-11/reading-column-parity.spec.ts and packages/web/e2e/sprint-11/citations-and-anchors.spec.ts, packages/web/e2e/fixtures/reading-measure.ts and packages/web/playwright.config.ts (DESIGN11-002's E2E_READING_GATED entry)",
    "in the overlay once: `(cd packages/web && npx wrangler d1 migrations apply DB --local)` (LIB10-007 finding: D1 state is per checkout)",
    "stop the main held stack first (Ctrl-C in its terminal; `lsof -nP -iTCP:8788 -sTCP:LISTEN` prints nothing), then from the overlay: `E2E_SEED_MODE=full E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` with DATABASE_URL=postgres://127.0.0.1:55411/holocron_nonprod",
    "the overlay serves today's product: 19 Library rows with data-document-id and plain-text titles, and `This document could not be found.` at every /library/<id>"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN default_world_held_stack is held, signed_in_operator_browser (with clipboard permissions) is signed in, and anonymous_public_context is open WHEN the spec runs the locked flow: /library row 2's title link to /library/00000000-0000-4000-8000-b00000000012, citation parity against Postgres and the observed follow, heading-id parity, the anchor click, clipboard read and reopen, the long-column measure, the records and the screenshot THEN every MUST of the locked flow desc holds and the artifact carries the three records of gate steps 41-43 byte for byte, with the .png at the locked path",
   "flow_ref": "UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view",
   "test_file": "packages/web/e2e/sprint-11/citations-and-anchors.spec.ts",
   "test_function": "UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --project=chromium --grep \"UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view\"",
   "test_tier": "e2e",
   "verification_service": "real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411) + real clipboard grant",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "maps_to_ac": null,
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411) + real clipboard grant",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "citations are stripped by the operator renderer (0 anchors against a stored 1) or rendered as inert text with no href or a relative href",
      "the two surfaces use different slug functions, so the operator's 14 h2 ids differ from the public page's",
      "the anchor is static decoration with no clipboard write bound (empty clipboard, or anything but the section URL)",
      "the copied URL does not reopen the section (the heading lands outside the reading pane)",
      "the long column is empty or truncated (a word count below the public band's) or the page is today's static stub",
      "the lane is stubbed: page.route interception of the citation, an init-script clipboard or injected cookies (banned by the governed policy)"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "default_world_held_stack",
      "action": {
       "actor": "user",
       "steps": [
        "sign in through [data-testid=\"sign-in-form\"] with clipboard permissions granted",
        "open /library and read row 2 (`nth(1)`) of [data-testid=\"library-row\"]",
        "click its title link `Edge Inference Cost Curves` (data-document-id `00000000-0000-4000-8000-b00000000012`)",
        "count .typeset anchors whose href equals a stored citations.source_url for 00000000-0000-4000-8000-b00000000012, on this page and on /d/share-e2e-long in the cookie-less context",
        "click the operator citation and record the main-frame navigation request with page.waitForRequest"
       ]
      },
      "end_state": {
       "must_observe": [
        "citations `1` operator, `1` public, `1` Postgres",
        "anchor text `Holocron edge inference benchmark corpus` on both surfaces",
        "href `https://example.com/e2e-long-form-edge-inference-cost-curves` on both surfaces",
        "followed request URL `https://example.com/e2e-long-form-edge-inference-cost-curves`",
        "the record `\"citations\": {\"operator\": 1, \"public\": 1, \"postgres\": 1}, \"citation_text\": \"Holocron edge inference benchmark corpus\", \"citation_href\": \"https://example.com/e2e-long-form-edge-inference-cost-curves\", \"followed_request\": \"https://example.com/e2e-long-form-edge-inference-cost-curves\"` exactly once in the artifact"
       ],
       "must_not_observe": [
        "0 citation anchors for a document that stores 1",
        "a citation rendered as inert text or with a relative href",
        "`This document could not be found.`"
       ]
      }
     },
     {
      "start_ref": "default_world_held_stack",
      "action": {
       "actor": "user",
       "steps": [
        "re-open /library/00000000-0000-4000-8000-b00000000012 and read every `.typeset h2` id; read them on /d/share-e2e-long too",
        "hover the heading `Latency under batch load` and click its `a[aria-label=\"Link to this section\"]`",
        "read navigator.clipboard.readText()",
        "open the clipboard URL in a fresh page of the same signed-in context"
       ]
      },
      "end_state": {
       "must_observe": [
        "`14` h2 ids on each surface and `14` `## ` headings in Postgres, the two id lists identical, the third `latency-under-batch-load`",
        "page.url() ending `#latency-under-batch-load`",
        "clipboard exactly `http://127.0.0.1:8788/library/00000000-0000-4000-8000-b00000000012#latency-under-batch-load`",
        "in the fresh page the heading's top edge inside the reading pane (`reopened_heading_in_view: true`)",
        "the record `\"headings\": {\"operator\": 14, \"public\": 14, \"postgres\": 14}, \"heading_ids_equal\": true, \"anchor_slug\": \"latency-under-batch-load\", \"public_slug\": \"latency-under-batch-load\", \"clipboard\": \"http://127.0.0.1:8788/library/00000000-0000-4000-8000-b00000000012#latency-under-batch-load\", \"reopened_heading_in_view\": true` exactly once in the artifact"
       ],
       "must_not_observe": [
        "an empty clipboard",
        "a slug that differs between the operator page and the public page",
        "a clipboard URL under /d/ (the public address) or with no fragment"
       ]
      }
     },
     {
      "start_ref": "default_world_held_stack",
      "action": {
       "actor": "user",
       "steps": [
        "run collectReadingMeasure on the operator column of document 18 and on /d/share-e2e-long",
        "write the full-page screenshot and flush the artifact"
       ]
      },
      "end_state": {
       "must_observe": [
        "band text `25 min · 4,925 words` on both surfaces (`4925` words each)",
        "operator inkContrast of at least `7`",
        "chromeHits `0` on both surfaces",
        "operator characters per line between `45` and `75`",
        "the record `\"word_count\": {\"operator\": 4925, \"public\": 4925}, \"contrast_at_least_7\": true, \"chrome_hits\": {\"operator\": 0, \"public\": 0}, \"chars_per_line_45_to_75\": true` exactly once; a `.png` of more than `0` bytes at the locked path"
       ],
       "must_not_observe": [
        "a word count below 4925 on the operator surface (a truncated column)",
        "an empty artifact file"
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
   "description": "GIVEN empty_world_held_stack is held on the private cluster instead of the default world WHEN the locked run_cmd runs THEN the spec fails before any row click naming `E2E_SEED_MODE=full` and the observed `0` documents; re-holding default_world_held_stack makes the same command pass",
   "flow_ref": "UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view",
   "test_file": "packages/web/e2e/sprint-11/citations-and-anchors.spec.ts",
   "test_function": "UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --project=chromium --grep \"UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view\"",
   "test_tier": "e2e",
   "verification_service": "real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411) + real clipboard grant",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411) + real clipboard grant",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the world check is removed or is a no-op, so the lane looks for a citation in an empty archive",
      "citation parity is a hardcoded constant instead of the Postgres citations rows",
      "the spec skips (test.skip) instead of failing on a wrong world"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "empty_world_held_stack",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run the locked run_cmd"
       ]
      },
      "end_state": {
       "must_observe": [
        "exit code `1`",
        "failure text contains `E2E_SEED_MODE=full`",
        "failure text reports `0` observed documents where `19` are required"
       ],
       "must_not_observe": [
        "`1 passed` on the empty world",
        "0 tests run (a skip)",
        "a citation click recorded in the artifact"
       ]
      }
     },
     {
      "start_ref": "default_world_held_stack",
      "action": {
       "actor": "cli_user",
       "steps": [
        "re-hold the default world (gate step 4)",
        "run the same run_cmd"
       ]
      },
      "end_state": {
       "must_observe": [
        "exit code `0`",
        "summary line `1 passed`"
       ],
       "must_not_observe": [
        "an empty artifact",
        "`No tests found`"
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
   "description": "GIVEN playwright.config.ts carries DESIGN11-002's E2E_READING_GATED entry and default_world_held_stack is held WHEN the spec is listed without the gate variable, then the locked run_cmd runs THEN without the variable the flow id is listed 0 times on either project; the locked run_cmd runs exactly 1 test and prints `1 passed`",
   "flow_ref": "UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view",
   "test_file": "packages/web/e2e/sprint-11/citations-and-anchors.spec.ts",
   "test_function": "UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --project=chromium --grep \"UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view\"",
   "test_tier": "e2e",
   "verification_service": "real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411) + real clipboard grant",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411) + real clipboard grant",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the spec is not covered by DESIGN11-002's E2E_READING_GATED entry, so a default collection runs it on the webkit iPhone project, which cannot grant clipboard-read",
      "the gate variable is ignored (a static exclusion), so the locked run_cmd reports `No tests found`",
      "the test title differs from the flow id, so --grep selects 0 tests"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_state": {
       "description": "the repo at this task's commit with no Playwright environment variables set",
       "seed_method": "cli",
       "records": [
        "`git grep -c E2E_READING_GATED packages/web/playwright.config.ts` prints at least `1` (DESIGN11-002's entry)"
       ]
      },
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --list 2>&1 | grep -c 'UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view' || true`"
       ]
      },
      "end_state": {
       "must_observe": [
        "grep count `0` for the flow id across both projects without E2E_READING_GATED"
       ],
       "must_not_observe": [
        "the flow id in a default (ungated) listing, on chromium or webkit"
       ]
      }
     },
     {
      "start_ref": "default_world_held_stack",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run the locked run_cmd"
       ]
      },
      "end_state": {
       "must_observe": [
        "Playwright prints `Running 1 test`",
        "summary line `1 passed`"
       ],
       "must_not_observe": [
        "`No tests found` with the gate variable set",
        "0 tests run"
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
   "description": "GIVEN pre_sprint_overlay serves the pre-sprint product on 127.0.0.1:8788 WHEN run_flow.py replays the locked run_cmd with --expect red, then twice without it on the sprint tree THEN the pre-sprint run fails with `@@GATE-EXIT=1@@` at the named locator, sealed at the locked red.log; both sprint-tree runs print PASS",
   "flow_ref": "UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view",
   "test_file": "packages/web/e2e/sprint-11/citations-and-anchors.spec.ts",
   "test_function": "UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --project=chromium --grep \"UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view\"",
   "test_tier": "e2e",
   "verification_service": "real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411) + real clipboard grant",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411) + real clipboard grant",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the RED is captured with a missing spec or a different command (run_flow's cmd_sha binding rejects it)",
      "the RED is captured against a disconnected stack (connection refused) instead of the real pre-sprint product",
      "the red.log is hand-edited or static instead of produced by the runner",
      "the assertions are loose enough that the pre-sprint stub passes"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "pre_sprint_overlay",
      "action": {
       "actor": "cli_user",
       "steps": [
        "serve the pre-sprint tree on 8788 over the freshly seeded default world",
        "run `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir <this task's worktree>/.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page --flow UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view --expect red`"
       ]
      },
      "end_state": {
       "must_observe": [
        "run_flow exit code `0` (the expected failure happened)",
        "the red.log trailer `@@GATE-EXIT=1@@`",
        "a named failure: row 2's title link or `[data-testid=\"document-reading-column\"]` on /library/00000000-0000-4000-8000-b00000000012 not found within `15000` ms"
       ],
       "must_not_observe": [
        "a red.log whose failure is a boot, connection or world-check error",
        "`1 passed` against the pre-sprint tree",
        "an empty red.log"
       ]
      }
     },
     {
      "start_ref": "default_world_held_stack",
      "action": {
       "actor": "cli_user",
       "steps": [
        "stop the overlay; re-hold the default world from this task's worktree",
        "run `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir <this task's worktree>/.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page --flow UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view` twice"
       ]
      },
      "end_state": {
       "must_observe": [
        "both runs print `PASS` with artifact_fresh=True, surface_ok=True, coldboot_ok=True and red_proof_ok=True"
       ],
       "must_not_observe": [
        "the red.log's named failure on the sprint tree",
        "0 tests run"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "The operator-shell policy (as amended by LIB11-004) governs citations-and-anchors.spec.ts (exit 0), with [data-testid=\"document-reading-column\"] in executable code and no page.route, context.route or addInitScript.",
   "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed",
   "maps_to_ac": "AC-1",
   "test_type": "integration"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The coldboot policy governs citations-and-anchors.spec.ts (exit 0); the spec carries no x-holocron-inner-render or other forbidden seed pattern.",
   "verify": "python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --policy .spec/e2e-policy/coldboot.json --governed",
   "maps_to_ac": "AC-1",
   "test_type": "integration"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "Each record of gate steps 41-43 occurs exactly once byte for byte, composed by hand and flushed before the late assertions.",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --project=chromium --grep \"UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view\"",
   "maps_to_ac": "AC-1",
   "test_type": "e2e"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "Citation parity is computed from `SELECT count(*), source_title, source_url FROM citations WHERE document_id = '00000000-0000-4000-8000-b00000000012'` at run time, never a constant.",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --project=chromium --grep \"UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view\"",
   "maps_to_ac": "AC-1",
   "test_type": "e2e"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The clipboard is read only after context.grantPermissions(['clipboard-read', 'clipboard-write']); the reopen uses a fresh page in the same signed-in context.",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --project=chromium --grep \"UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view\"",
   "maps_to_ac": "AC-1",
   "test_type": "e2e"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "LIB11-005",
  "commit_sha": "ae631e29a31248dffb98f2d7092101c5396daa89",
  "done": "The flow-2 gate lane landed on main as e3c48cbfa: packages/web/e2e/sprint-11/citations-and-anchors.spec.ts (imports LIB11-004's reading-column-world.ts, seals citation/heading/clipboard/measure parity against Postgres and both surfaces), the sealed RED pair force-added at the locked evidence paths (.red store under e2e-evidence/UC-LIB-03/ and the declared .red.log), the GREEN artifact pair (.json with byte-exact H1-H3 records + the 4.0MB side-by-side .png), and cycle-1/cycle-2 evidence under .tmp/LIB11-005/; run_flow plays PASS with exit=0 artifact_fresh=True surface_ok=True coldboot_ok=True red_proof_ok=True.",
  "deviations": [
    "TC-4's literal `SELECT count(*), source_title, source_url FROM citations ...` is invalid Postgres without GROUP BY, so the spec runs `SELECT source_title, source_url FROM citations WHERE document_id = '...'` and derives the count from the returned rows (packages/web/e2e/sprint-11/citations-and-anchors.spec.ts:230).",
    "The locked .png is a side-by-side operator+public composition built in a scratch page (the sibling flow-1 pattern) rather than a single full-page shot; gate step 44 only requires a non-empty file at the path.",
    "The clipboard read calls page.bringToFront() before navigator.clipboard.readText() (spec:355) because Chromium grants clipboard access only to a focused page — an environment necessity the task's interaction notes flagged and the spec enacts."
  ],
  "concerns": [
    "H3's chars_per_line band (45-75) is the most fragile pinned number: it comes from Range line-box geometry, so any font, tracking, or measure change can drift it out of band and red the gate.",
    "The governed surface check only credits [data-testid=\"document-reading-column\"] when the literal sits inline inside an observation window (spec:259) — a future refactor to the OPERATOR_ROOT constant at :68 silently fails e2e_surface_check with PRODUCT_TARGET_MISSING.",
    "The clipboard step depends on real window focus (bringToFront); a future change to parallel workers, headful runs, or another page stealing focus could flake the readText even though the write succeeded."
  ],
  "findings": [
    "run_flow.py derives the .red store filename from the flow id verbatim, so the slash in `UC-LIB-03/...` creates a nested directory — the store lives at .tmp/<sprint>/e2e-evidence/UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view.red while the declared red_proof is the flat .red.log beside the artifact; both paths need force-adding or the store is dropped on merge.",
    "The pre-sprint overlay (6163fd2bc) renders /library rows with plain-text titles, so the RED fails at row 2's title-link locator, never at [data-testid=\"document-reading-column\"]; a future overlay on a commit that already has DESIGN11-003's row links would move the named failure to the reading-column locator (AC-4 accepts either).",
    "The overlay is orchestrator-owned and its retirement after LIB11-004's merge blocked the RED seal mid-task until re-provisioning; the fixture's provisioning step is a dispatch precondition, not something the implementer can recover around.",
    "run_flow resolves the project root as the nearest .git/.spec above --sprint-dir, so invoking it with the task worktree's sprint dir keeps the evidence store, red proof, and logs inside the worktree — the ADDED boundary contract is correct and load-bearing."
  ],
  "scope_impact": [],
  "feedback": [
    "Write TC-4's oracle SQL in runnable Postgres — as written it cannot execute and forced reinterpretation.",
    "State the precondition that /tmp/s11-red-overlay must exist before implementer dispatch (provision at sprint start or re-provision per task); the retire-after-merge cycle left LIB11-005 blocked on the RED seal until a mid-task re-dispatch.",
    "Note in the fixture or run_cmd that `DATABASE_URL=\"$DATABASE_URL\"` requires a caller-exported DATABASE_URL (the locked URL is already pinned in gate steps 1-2)."
  ]
}
```
