# LIB11-004 — Sprint-11 gate lane, flow 1: document 12 in the operator's reading column and at /d/share-e2e-figures show 5 decoded figures each, the same 672px measure, the same full-bleed chart, 328 words and no operator chrome in the measure, with operator figures served by the authed route with Postgres-matching bytes; surface-policy amendment and sealed RED

> Sprint: [`sprint-11-the-operator-s-reading-column-is-the-stranger-s-page`](./SPRINT.md) · Sequence: 11 · Wave: D
> AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> POINTS: 8 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: 04ae11f75cf619beab0e382bf5b1bfb9c921e62e
> PROPOSED-BY: nextjs-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 (2026-09-18) · validate_scenario zero violations · projection invariant PASS · rubric 115/115

AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

## BACKGROUND

Author the flow-1 spec to its human-flows desc, carrying every declared deviation. Measure both surfaces with DESIGN11-002's collector; hash the three operator asset responses with the context's cookies against file_objects.content_hash; compose R1-R5 by hand from observed values, flush them before the late assertions, and save the full-page screenshot of both surfaces at the .png path. Amend operator-shell-surface.json additively (sprint-08/09/10 precedent) and prove `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test <spec> --policy .spec/e2e-policy/operator-shell-surface.json --governed` and the coldboot checker exit 0, and that the sprint-07 to sprint-10 specs still pass the amended policy. Verify run_flow green twice (artifact_fresh, surface_ok, coldboot_ok, red_proof_ok).

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST derive every expected count, hash and id from read-only psql or from the other surface at run time, then compare with the pinned numbers; a mismatch fails the spec.
- MUST: MUST bound every wait on a sprint-11 surface at 15s and flush the artifact before the late assertions, so a RED names what it saw.
- NEVER: NEVER fabricate the session or the world: real-form sign-in only, no page.route, context.route, addInitScript, addCookies or storageState cookies, no INSERT; the spec never contains x-holocron-inner-render.
- STRICTLY: STRICTLY the locked binding: the test title is the flow id, the verify is the human-flows.json run_cmd byte for byte, and records R1-R5 equal gate steps 30-34 byte for byte.

## SPECIFICATION

**Objective:** Deliver the sprint's flow-1 gate lane: one replayable, gated browser proof that the operator's reading column and the stranger's page are one renderer with two mounts differing only by assetBase, checked against Postgres, with a sealed RED on the pre-sprint product and the additive policy amendment.

**Success state:** The locked run_cmd prints `1 passed` twice through run_flow.py (artifact_fresh, surface_ok, coldboot_ok and red_proof_ok all true); gate steps 29-35 hold (five greps print `1`, the .png exists); the red.log sits at its locked path naming the missing row link or reading column; both governed checkers exit 0 on this spec and every sprint-07..10 operator-shell spec still passes the amended policy.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **default_world_held_stack** (cli): The gate's held default world: the unchanged `E2E_SEED_MODE=full` seed (documents=19, document_assets=6) on the private Postgres 18 cluster 127.0.0.1:55411/holocron_nonprod, served by the harness workerd on 127.0.0.1:8788 and the harness origin on 127.0.0.1:14112
  - gate steps 1-2: the private cluster answers `holocron_nonprod:55411` (never the shared 5432 cluster)
  - gate step 3: `(cd packages/web && npx wrangler d1 migrations apply DB --local)` exits 0
  - gate step 4: `E2E_SEED_MODE=full E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `seed gate passed ... (documents=19 document_assets=6)`, `services ready`, then `holding`; harness Gate 6b bootstraps operator@holocron.local
  - gate step 5 psql: `00000000-0000-4000-8000-b0000000000c|Edge Inference Cost Curves|share-e2e-figures|5|3|4` and `00000000-0000-4000-8000-b00000000012|Edge Inference Cost Curves|share-e2e-long|0|0|14`
  - gate step 6 psql: `1|Holocron edge inference benchmark corpus|https://example.com/e2e-long-form-edge-inference-cost-curves`
  - the world comes only from the real `holo seed:e2e --reset` entrypoint the harness runs; specs read Postgres with SELECT only
- **signed_in_operator_browser** (ui_flow): A fresh Chromium context (Desktop Chrome, 1440x1000, 0 cookies) signed in through the real /sign-in form on the held Worker
  - sprint-10 library-world.ts `signIn(page)`: `page.goto('/sign-in')`, fill [data-testid="sign-in-form"] with the harness Gate 6b local credential `operator@holocron.local` / `holocron-e2e-operator`, land on /chats
  - the session cookie is minted by BetterAuth into the harness D1; never addCookies, a storageState cookie, page.route or addInitScript
- **anonymous_public_context** (ui_flow): A second, cookie-less Chromium context at 1440x1000 on the same held Worker
  - `browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 1000 } })` (the only legal storageState form)
  - it opens the real public URL with a relative `page.goto('/d/...')`
- **empty_world_held_stack** (cli): A wrong world on the same private cluster: the harness booted in sprint-08's empty mode (0 documents)
  - `E2E_SEED_MODE=empty E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `(documents=0 document_assets=0)` (SHELL08-003 mode)
  - after using this fixture, re-hold the default world with gate step 4 before any sprint-11 flow run
- **pre_sprint_overlay** (cli): The pre-sprint product (commit 6163fd2bc) with only this lane's files copied in, served on 127.0.0.1:8788 over a freshly seeded default world on the private cluster
  - the orchestrator provisions a linked checkout at /tmp/s11-red-overlay on 6163fd2bc (18c55dddf and f77ed7469 on top of it carry planning and docs only); the implementer never creates or retires it
  - in the overlay: `pnpm install --frozen-lockfile`, then copy in packages/web/e2e/sprint-11/reading-column-world.ts and packages/web/e2e/sprint-11/reading-column-parity.spec.ts, packages/web/e2e/fixtures/reading-measure.ts and packages/web/playwright.config.ts (DESIGN11-002's E2E_READING_GATED entry)
  - in the overlay once: `(cd packages/web && npx wrangler d1 migrations apply DB --local)` (LIB10-007 finding: D1 state is per checkout)
  - stop the main held stack first (Ctrl-C in its terminal; `lsof -nP -iTCP:8788 -sTCP:LISTEN` prints nothing), then from the overlay: `E2E_SEED_MODE=full E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` with DATABASE_URL=postgres://127.0.0.1:55411/holocron_nonprod
  - the overlay serves today's product: 19 Library rows with data-document-id and plain-text titles, and `This document could not be found.` at every /library/<id>

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — FLOW 1 (core, PRIMARY): document 12's operator column and /d/share-e2e-figures show 5 decoded figures each at the same 672px measure with the same full-bleed chart, 328 words and no operator chrome in the measure, and the operator figures come from the authed route with Postgres-matching bytes

**GIVEN** default_world_held_stack is held, signed_in_operator_browser is signed in, and anonymous_public_context is open  
**WHEN** the spec runs the locked flow: /library row 8's title link to /library/00000000-0000-4000-8000-b0000000000c, scroll and measure the operator column, measure /d/share-e2e-figures in the cookie-less context, hash the 3 operator asset responses against Postgres, compose R1-R5 and the screenshot  
**THEN** every MUST of the locked flow desc holds, the artifact carries the five records of gate steps 30-34 byte for byte, and the locked .png shows both surfaces

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str` |
| Test file | `packages/web/e2e/sprint-11/reading-column-parity.spec.ts` |
| Test function | `UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str` |
| Tier | `e2e` |
| Verification service | real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411) |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --project=chromium --grep "UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411)
- **negative control** — would fail if:
  - the operator page is today's static stub: no [data-testid="document-reading-column"], 0 figures and a word count of 0
  - the operator mount forks DocumentBody or keeps a max-width wrapper, so the measure leaves 672px or the full-bleed chart is not wider than the measure
  - figures are omitted or broken on the operator side (count or decoded below 5), for example assetBase reuses /d/share-e2e-figures/assets or the authed route is a no-op
  - the authed asset route serves empty, stale or mocked bytes (sha256 differs from file_objects.content_hash) or a cacheable header
  - operator chrome (a share switch, Ask about this, a badge or a glow) is left inside the measure
  - the lane is stubbed: page.route interception or injected cookies (banned by the governed policy)
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `default_world_held_stack` · actor: user
  - step: sign in through [data-testid="sign-in-form"]
  - step: open /library and read row 8 (`nth(7)`) of [data-testid="library-row"]
  - step: click that row's title link `Edge Inference Cost Curves` (its data-document-id is `00000000-0000-4000-8000-b0000000000c`)
  - step: scroll every operator figure into view inside the AppShell pane, then run collectReadingMeasure('[data-testid="document-reading-column"]')
  - must_observe: URL path `/library/00000000-0000-4000-8000-b0000000000c`
  - must_observe: `5` figures and `5` decoded images in the operator .typeset
  - must_observe: measure track `672` px
  - must_observe: the data-full-bleed chart (fileObjectId `00000000-0000-77cf-a990-297acca9f8ce`) wider than `672` px
  - must_observe: provenance band text `2 min · 328 words`
  - must_observe: operator inkContrast of at least `7`
  - must_observe: interactive census `[5, 5, 1, 0]`
  - must_observe: chromeHits `0`, nonRuleBorders `0`, badges `0`
  - must_not_observe: `This document could not be found.`
  - must_not_observe: a figure count of 0
  - must_not_observe: an empty reading column (word count 0)
  - must_not_observe: a `Share publicly` switch or an `Ask about this` control inside the measure
- **case 2** — start `anonymous_public_context` · actor: user
  - step: open /d/share-e2e-figures at 1440x1000
  - step: scroll every figure into view
  - step: run collectReadingMeasure('.reading-column')
  - must_observe: `5` figures and `5` decoded images
  - must_observe: measure track `672` px
  - must_observe: relative asset base `/d/share-e2e-figures/assets`
  - must_observe: the same 2 absolute `/article/share-e2e-figures/assets/` srcs as the operator page
  - must_observe: band text `2 min · 328 words`
  - must_observe: interactive census `[5, 5, 1, 0]`
  - must_not_observe: 0 figures on the public page
  - must_not_observe: a width divergence above 5% between the surfaces
- **case 3** — start `default_world_held_stack` · actor: api_client
  - step: GET each of the 3 document-relative operator srcs with page.request (the context's own cookies)
  - step: SELECT fo.id::text, fo.content_hash FROM document_assets da JOIN file_objects fo ON fo.id::text = da.file_object_id::text WHERE da.document_id = '00000000-0000-4000-8000-b0000000000c'
  - step: compose records R1-R5 by hand, flush the artifact, and write the side-by-side screenshot
  - must_observe: `3` responses `200 image/png` with Cache-Control `private, no-store`
  - must_observe: `3` sha256 values equal to Postgres content_hash, including `305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6` for the chart
  - must_observe: each of the five gate-step 30-34 records exactly once in the artifact, e.g. `"measure_px": {"operator": 672, "public": 672}, "within_5_percent": true, "wide_breaks_out": {"operator": true, "public": true}`
  - must_observe: a `.png` of more than `0` bytes at the locked path
  - must_not_observe: a 302, 307 or 401 for an asset fetched with the operator's own cookies
  - must_not_observe: `public` or `max-age` in an operator asset Cache-Control
  - must_not_observe: an empty artifact file

</details>

### AC-2 — The lane fails closed, naming the remedy, when the held world is not the default seed

**GIVEN** empty_world_held_stack is held on the private cluster instead of the default world  
**WHEN** the locked run_cmd runs  
**THEN** the spec fails before any row click with a message naming `E2E_SEED_MODE=full` and the observed `0` documents; re-holding default_world_held_stack makes the same command pass

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str` |
| Test file | `packages/web/e2e/sprint-11/reading-column-parity.spec.ts` |
| Test function | `UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str` |
| Tier | `e2e` |
| Verification service | real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411) |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --project=chromium --grep "UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411)
- **negative control** — would fail if:
  - the world check is removed or is a no-op, so the lane measures an empty archive
  - the check reads the document count from the page instead of Postgres, so a static page passes it
  - the spec skips (test.skip) instead of failing on a wrong world
- **evidence**: stdout (capture required: True)
- **case 1** — start `empty_world_held_stack` · actor: cli_user
  - step: run the locked run_cmd
  - must_observe: exit code `1`
  - must_observe: failure text contains `E2E_SEED_MODE=full`
  - must_observe: failure text reports `0` observed documents where `19` are required
  - must_not_observe: `1 passed` on the empty world
  - must_not_observe: 0 tests run (a skip)
  - must_not_observe: a row click recorded in the artifact
- **case 2** — start `default_world_held_stack` · actor: cli_user
  - step: re-hold the default world (gate step 4)
  - step: run the same run_cmd
  - must_observe: exit code `0`
  - must_observe: summary line `1 passed`
  - must_not_observe: an empty artifact
  - must_not_observe: `No tests found`

</details>

### AC-3 — The locked run_cmd collects exactly the one flow test, and a default collection excludes this spec

**GIVEN** playwright.config.ts carries DESIGN11-002's E2E_READING_GATED testIgnore entry and default_world_held_stack is held  
**WHEN** the spec is listed without E2E_READING_GATED, then the locked run_cmd runs  
**THEN** without the variable the flow id is listed 0 times; the locked run_cmd runs exactly 1 test and prints `1 passed`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str` |
| Test file | `packages/web/e2e/sprint-11/reading-column-parity.spec.ts` |
| Test function | `UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str` |
| Tier | `e2e` |
| Verification service | real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411) |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --project=chromium --grep "UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411)
- **negative control** — would fail if:
  - the E2E_READING_GATED testIgnore entry is missing, so a default collection runs the spec on the webkit iPhone project
  - the gate variable is ignored (a static exclusion), so the locked run_cmd reports `No tests found`
  - the test title differs from the flow id, so --grep selects 0 tests
- **evidence**: stdout (capture required: True)
- **case 1** — start `-` · actor: cli_user
  - step: run `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --project=chromium --list 2>&1 | grep -c 'UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str' || true`
  - must_observe: grep count `0` for the flow id without E2E_READING_GATED
  - must_not_observe: the flow id in a default (ungated) listing
- **case 2** — start `default_world_held_stack` · actor: cli_user
  - step: run the locked run_cmd
  - must_observe: Playwright prints `Running 1 test`
  - must_observe: summary line `1 passed`
  - must_not_observe: `No tests found` with the gate variable set
  - must_not_observe: 0 tests run
  - must_not_observe: `2 passed` (a broader selection)

</details>

### AC-4 — The locked run_cmd fails on the pre-sprint product for the named reason, then passes twice on the sprint product

**GIVEN** pre_sprint_overlay serves the pre-sprint /library on 127.0.0.1:8788 over a freshly seeded default world  
**WHEN** run_flow.py replays the locked run_cmd with --expect red, then twice without it on the sprint tree  
**THEN** the pre-sprint run fails with `@@GATE-EXIT=1@@` at the named locator (row 8's title link, or document-reading-column), sealed at the locked red.log; both sprint-tree runs print PASS

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str` |
| Test file | `packages/web/e2e/sprint-11/reading-column-parity.spec.ts` |
| Test function | `UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str` |
| Tier | `e2e` |
| Verification service | real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411) |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --project=chromium --grep "UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411)
- **negative control** — would fail if:
  - the RED is captured with a missing spec or a different command, so it fails for a reason unrelated to the reading column (run_flow's cmd_sha binding rejects it)
  - the RED is captured against a disconnected stack (connection refused) instead of the real pre-sprint product
  - the red.log is hand-edited or static instead of produced by the runner
  - the assertions are loose enough that the pre-sprint stub passes
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `pre_sprint_overlay` · actor: cli_user
  - step: serve the pre-sprint tree on 8788 over the freshly seeded default world
  - step: run `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir <this task's worktree>/.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page --flow UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str --expect red`, which executes the locked run_cmd
  - must_observe: run_flow exit code `0` (the expected failure happened)
  - must_observe: the red.log trailer `@@GATE-EXIT=1@@`
  - must_observe: a named failure in the red.log: row 8's title link or `[data-testid="document-reading-column"]` not found within `15000` ms
  - must_not_observe: a red.log whose failure is a boot, connection or world-check error
  - must_not_observe: `1 passed` against the pre-sprint tree
  - must_not_observe: an empty red.log
- **case 2** — start `default_world_held_stack` · actor: cli_user
  - step: stop the overlay stack; re-hold the default world from this task's worktree (gate steps 3-4)
  - step: run `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir <this task's worktree>/.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page --flow UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str` twice
  - must_observe: both runs print `PASS` with artifact_fresh=True, surface_ok=True, coldboot_ok=True and red_proof_ok=True
  - must_not_observe: the red.log's named failure on the sprint tree
  - must_not_observe: 0 tests run

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | The amended operator-shell policy governs reading-column-parity.spec.ts (exit 0), with [data-testid="document-reading-column"] observed in executable code and every page.goto in the relative `/sign-in` or `/library` form. | AC-1 | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` |
| TC-2 | The coldboot policy governs reading-column-parity.spec.ts (exit 0): the spec carries no `x-holocron-inner-render`, `?theme=`, `.wrangler/state` or dark-class planting; coldboot.json is not edited. | AC-1 | `python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` |
| TC-3 | The artifact is valid JSON, flushed before the late assertions, and each record of gate steps 30-34 occurs exactly once byte for byte (', ' and ': ' separators, composed by hand, never JSON.stringify of an object). | AC-1 | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --project=chromium --grep "UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str"` |
| TC-4 | Rows are identified by data-document-id and index (row 8 = document 12), never by title; every wait on a sprint-11 surface is bounded at 15s. | AC-4 | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --project=chromium --grep "UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str"` |
| TC-5 | The 3 operator asset bytes are fetched with page.request (the context's own cookies) and compared with Postgres content_hash; no curl, no minted cookie. | AC-1 | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --project=chromium --grep "UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str"` |

## READING LIST (canonical pattern first)

- `.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/SPRINT.md` :TESTING-GATE steps 1-6, 20, 26-35; Deferred (declared deviations) — the world, the literal records and the flow-1 deviations this spec carries
- `.spec/scenarios/UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str.scenario.md` :whole file — the locked scenario: must_observe, must_not_observe, negative controls
- `.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/human-flows.json` :flow 1 — the MUST list, the eight declared deviations and the negative controls to assert
- `packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts` :1-120, 183-230 — PRIMARY PATTERN: gated header, records flushed before late assertions, bounded existence probes
- `packages/web/e2e/sprint-10/library-world.ts` :100-200, 500-520 — signIn and psqlRows to import (read only; sprint-10 files are never edited)
- `packages/web/e2e/fixtures/reading-measure.ts` :whole file (DESIGN11-002) — collectReadingMeasure fields and widthDivergencePct
- `packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts` :whole file (DESIGN11-002) — how the ruler is invoked on /d/share-e2e-figures
- `.spec/e2e-policy/operator-shell-surface.json` :whole file — AMEND TARGET: $comment log and require_product_target_any; DRIVER FORM TRAP
- `.spec/e2e-policy/coldboot.json` :whole file — forbidden seed patterns the spec must avoid
- `packages/web/components/screens/DocumentScreen.tsx` :whole file (after DESIGN11-001) — data-testid=document-reading-column and what renders inside .typeset
- `packages/web/components/screens/PublicReaderScreen.tsx` :80-100 — the public .reading-column composition the operator mirrors
- `packages/platform/src/db/seed-e2e.ts` :247, 335-349 — document 12 and 18 content, figures and citation
- `~/Projects/brain/tools/gate-evidence/run_flow.py` :usage block — --expect red, cmd_sha binding and the PASS fields

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/web/e2e/sprint-11/reading-column-parity.spec.ts (NEW)`
- `packages/web/e2e/sprint-11/reading-column-world.ts (NEW)`
- `.spec/e2e-policy/operator-shell-surface.json (MODIFY — additive SPRINT-11 amendment: product target [data-testid="document-reading-column"])`
- `.tmp/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/e2e-evidence/UC-LIB-03-the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str.json (NEW)`
- `.tmp/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/e2e-evidence/UC-LIB-03-the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str.png (NEW)`
- `.tmp/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/e2e-evidence/UC-LIB-03-the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str.red.log (NEW)`
- `.tmp/LIB11-004/** (NEW)`

**WRITE-PROHIBITED:**

- packages/web/components/**
- packages/web/app/**
- packages/web/server/**
- packages/web/playwright.config.ts
- packages/platform/**
- packages/web/e2e/sprint-10/**

**SUPERSEDES:** —

## CAPABILITY CHAIN

- touches: CAP-EDGE-01
- provides:
  - packages/web/e2e/sprint-11/reading-column-world.ts (shared helpers for flow 2)
  - flow-1 artifact records R1-R5
  - reading-column-world.ts exports readReadingWorld() (fail-closed default-world check over read-only psql naming E2E_SEED_MODE=full), openRowDocument(page, rowIndex, documentId) (row by data-document-id and index, title-link click and URL wait, each bounded at 15s), and re-exports sprint-10 library-world.ts signIn and psqlRows
- consumes:
  - DESIGN11-002 collectReadingMeasure
  - LIB11-003
  - DESIGN11-001
  - DESIGN11-003
  - LIB11-002

**Boundary contracts:**

- records R1-R5 byte-exact to gate steps 30-34
- the Postgres oracle is read-only psql; sign-in only through the real form; no addCookies, no storageState literal, no page.route/context.route/addInitScript
- the RED is sealed with run_flow --expect red on a pre-sprint overlay at 6163fd2bc booted E2E_SEED_MODE=full; the named failure is the missing [data-testid="document-reading-column"] (the row title is not a link, or the page shows the stub)
- ADDED: rows are identified by data-document-id and index (row 8 = document 12, row 2 = document 18), never by title: documents 12 and 18 share it
- ADDED: every wait on a sprint-11 surface (the row title link, the URL, the reading column) is bounded at 15s so the RED dies at the named locator instead of riding the 600s test timeout (LIB10-006 finding)
- ADDED: the locked .png holds both surfaces side by side (operator left, public right), composed in a scratch page from the two page.screenshot({ fullPage: true }) buffers; no image library is added
- ADDED: run_flow is invoked with this task's worktree sprint dir so the red.log, evidence store and artifact land inside the worktree for committing (LIB10-006 finding); gate-step paths resolve on main after the merge
- ADDED: the policy amendment is additive only: SPRINT-11 AMENDMENT in $comment plus one require_product_target_any entry; no earlier entry and no banned_patterns entry changes

## DESIGN / CODE PATTERN

**References:**

- .spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/SPRINT.md (steps 26-35 and the Deferred section)
- .spec/prds/web-client/11-e2e-testing-criteria.md (T-LIB-009, T-LIB-010)
- packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts (the gated, fail-closed lane this spec follows)
- .spec/prds/web-client/design/reference/library-dc/07.png (the drawn column; the token table wins, deviation 7)

**Interaction notes:**

- ORDER: world check (readReadingWorld: documents 19, document 12 image nodes 5 and asset rows 3, document 18 headings 14, citations 1; throws naming E2E_SEED_MODE=full) -> signIn -> page.goto('/library') -> row = [data-testid="library-row"].nth(7); assert its data-document-id is 00000000-0000-4000-8000-b0000000000c -> row.getByRole('link', { name: 'Edge Inference Cost Curves', exact: true }).click({ timeout: 15_000 }) -> waitForURL(pathname) 15s -> expect page.locator('[data-testid="document-reading-column"]') visible 15s -> for each figure: scrollIntoViewIfNeeded, then expect.poll(img.complete && naturalWidth > 0) -> collectReadingMeasure on the operator root -> public context: page.goto('/d/share-e2e-figures'), same scroll, collect on '.reading-column' -> page.request.get for the 3 document-relative srcs -> compose R1-R5 by hand, flush -> screenshots -> late assertions. ORACLES: widthDivergencePct(operator, public) <= 5; operator_only_controls_in_measure = interactive.other on the operator plus any [role="switch"] or `Ask about this` control inside its .typeset; element_kinds_equal compares the tagName multiset of `.typeset *` on both surfaces; word counts parse /([\d,]+) words/ from [data-provenance-band]. ARTIFACT: `{\n  "flow": "UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str",\n  <R1>,\n  ...,\n  <R5>\n}` with values interpolated from observations. SCREENSHOT: take both page.screenshot({ fullPage: true }) buffers, then in a third page setContent a two-column flex of <img src="data:image/png;base64,..."> and screenshot it to the locked .png. TRAPS: (1) document_assets ids are TEXT, so cast both sides with ::text (LIB10-006 uuid = text finding); (2) the operator column scrolls inside AppShell's overflow pane, never the window, so scroll figures into view rather than window.scrollTo; (3) non-first figures are loading=lazy; (4) the full-bleed chart spans the operator pane (about 1,160px), so assert 'wider than 672', never 1440; (5) page.goto must use relative paths (the policy's DRIVER FORM TRAP); (6) page.request shares the context's cookies, so no cookie handling is written.

**Pattern:** Gated, fail-closed Playwright lane on a shared world helper, replayed by run_flow.py (LIB10-006)

**Pattern source:** `packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts:90-120, 183-230; packages/web/e2e/sprint-10/library-world.ts:154-175, 504-518`

**Anti-pattern:** Measuring with inline helpers instead of DESIGN11-002's collector; identifying rows by title; asserting on the window scroll; JSON.stringify for the records; an unbounded click that rides the test timeout; editing sprint-10 files or playwright.config.ts from this task.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify before changing product code and capture the failure (tdd_mode `red_first`).
2. GREEN: implement within WRITE-ALLOWED only; iterate until every AC's scenario must_observe holds against REAL services and must_not_observe is absent.
3. REFACTOR: keep the boundary contracts; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- **World held (gate steps 1-6)**: `gate steps 1-6 exactly as SPRINT.md writes them` — `holocron_nonprod:55411`; `(documents=19 document_assets=6)`; the four step-5 lines; the step-6 citation line
- **Collector self-check (gate step 52)**: `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --project=chromium` — exit 0 and `2 passed`
- **RED seal (pre-sprint overlay)**: `` with pre_sprint_overlay serving 8788, run `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir <this task's worktree>/.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page --flow UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str --expect red`; then Ctrl-C the overlay stack and hand the overlay back to the orchestrator, which retires it `` — exit 0; .tmp/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/e2e-evidence/UC-LIB-03-the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str.red.log exists with `@@GATE-EXIT=1@@` and the named row-link or reading-column locator failure
- **GREEN twice**: `` re-hold default_world_held_stack from this worktree, then `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir <this task's worktree>/.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page --flow UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str` twice `` — both print PASS with artifact_fresh=True surface_ok=True coldboot_ok=True red_proof_ok=True
- **Pinned records and screenshot (gate steps 30-35)**: `gate steps 30-35 exactly as SPRINT.md writes them (paths resolve on main after the merge)` — `1` five times, then `present`
- **Governed checkers**: `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed && python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` — exit 0
- **Amendment is additive (sprint-07..10 operator specs)**: `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed && python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed && python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-08/empty-vs-unreachable.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed && python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed && python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-09/exact-phrase-rank-one.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed && python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed && python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` — exit 0 for all seven; `git diff 6163fd2bc -- .spec/e2e-policy/operator-shell-surface.json` adds lines only
- **Gated collection**: `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --project=chromium --list 2>&1 | grep -c 'UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str' || true ; E2E_READING_GATED=1 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --project=chromium --list 2>&1 | grep -c 'UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str' || true` — `0` then `1`
- **Typecheck and lint**: `pnpm --filter @holocron/web run typecheck && cd packages/web && ../../node_modules/.bin/biome check e2e/sprint-11/reading-column-parity.spec.ts e2e/sprint-11/reading-column-world.ts` — exit 0
- **scope**: `git diff --name-only` must be a subset of WRITE-ALLOWED

## AGENT ASSIGNMENT

- planner: nextjs-planner · implementer: nextjs-implementer · reviewer: nextjs-reviewer
- rationale: A Playwright lane against the real held Worker in the LIB10-006 pattern (governed policy amendment, run_flow RED seal); it owns the first locked flow.

## EVIDENCE GATES

- requires_tests: True · requires_red_evidence: True · requires_seeded_evidence: True

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe observed; must_not_observe absent.
- Boundary contracts upheld; no stub, mock, or synthetic success on any path.
- Scope: `git diff --name-only` ⊆ WRITE-ALLOWED.

## DEPENDENCIES

- depends_on: LIB11-003, DESIGN11-001, DESIGN11-002, DESIGN11-003, LIB11-002 · blocks: LIB11-005, EDGE11-001

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/nextjs-rules/README.md
- ~/Projects/brain/docs/nextjs-testing-rules/README.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

- human_test_hook: five-figures-match-public-page

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LIB11-004",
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
   "description": "A fresh Chromium context (Desktop Chrome, 1440x1000, 0 cookies) signed in through the real /sign-in form on the held Worker",
   "seed_method": "ui_flow",
   "records": [
    "sprint-10 library-world.ts `signIn(page)`: `page.goto('/sign-in')`, fill [data-testid=\"sign-in-form\"] with the harness Gate 6b local credential `operator@holocron.local` / `holocron-e2e-operator`, land on /chats",
    "the session cookie is minted by BetterAuth into the harness D1; never addCookies, a storageState cookie, page.route or addInitScript"
   ]
  },
  "anonymous_public_context": {
   "description": "A second, cookie-less Chromium context at 1440x1000 on the same held Worker",
   "seed_method": "ui_flow",
   "records": [
    "`browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 1000 } })` (the only legal storageState form)",
    "it opens the real public URL with a relative `page.goto('/d/...')`"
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
    "in the overlay: `pnpm install --frozen-lockfile`, then copy in packages/web/e2e/sprint-11/reading-column-world.ts and packages/web/e2e/sprint-11/reading-column-parity.spec.ts, packages/web/e2e/fixtures/reading-measure.ts and packages/web/playwright.config.ts (DESIGN11-002's E2E_READING_GATED entry)",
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
   "description": "GIVEN default_world_held_stack is held, signed_in_operator_browser is signed in, and anonymous_public_context is open WHEN the spec runs the locked flow: /library row 8's title link to /library/00000000-0000-4000-8000-b0000000000c, scroll and measure the operator column, measure /d/share-e2e-figures in the cookie-less context, hash the 3 operator asset responses against Postgres, compose R1-R5 and the screenshot THEN every MUST of the locked flow desc holds, the artifact carries the five records of gate steps 30-34 byte for byte, and the locked .png shows both surfaces",
   "flow_ref": "UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str",
   "test_file": "packages/web/e2e/sprint-11/reading-column-parity.spec.ts",
   "test_function": "UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --project=chromium --grep \"UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str\"",
   "test_tier": "e2e",
   "verification_service": "real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411)",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "maps_to_ac": null,
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the operator page is today's static stub: no [data-testid=\"document-reading-column\"], 0 figures and a word count of 0",
      "the operator mount forks DocumentBody or keeps a max-width wrapper, so the measure leaves 672px or the full-bleed chart is not wider than the measure",
      "figures are omitted or broken on the operator side (count or decoded below 5), for example assetBase reuses /d/share-e2e-figures/assets or the authed route is a no-op",
      "the authed asset route serves empty, stale or mocked bytes (sha256 differs from file_objects.content_hash) or a cacheable header",
      "operator chrome (a share switch, Ask about this, a badge or a glow) is left inside the measure",
      "the lane is stubbed: page.route interception or injected cookies (banned by the governed policy)"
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
        "sign in through [data-testid=\"sign-in-form\"]",
        "open /library and read row 8 (`nth(7)`) of [data-testid=\"library-row\"]",
        "click that row's title link `Edge Inference Cost Curves` (its data-document-id is `00000000-0000-4000-8000-b0000000000c`)",
        "scroll every operator figure into view inside the AppShell pane, then run collectReadingMeasure('[data-testid=\"document-reading-column\"]')"
       ]
      },
      "end_state": {
       "must_observe": [
        "URL path `/library/00000000-0000-4000-8000-b0000000000c`",
        "`5` figures and `5` decoded images in the operator .typeset",
        "measure track `672` px",
        "the data-full-bleed chart (fileObjectId `00000000-0000-77cf-a990-297acca9f8ce`) wider than `672` px",
        "provenance band text `2 min · 328 words`",
        "operator inkContrast of at least `7`",
        "interactive census `[5, 5, 1, 0]`",
        "chromeHits `0`, nonRuleBorders `0`, badges `0`"
       ],
       "must_not_observe": [
        "`This document could not be found.`",
        "a figure count of 0",
        "an empty reading column (word count 0)",
        "a `Share publicly` switch or an `Ask about this` control inside the measure"
       ]
      }
     },
     {
      "start_ref": "anonymous_public_context",
      "action": {
       "actor": "user",
       "steps": [
        "open /d/share-e2e-figures at 1440x1000",
        "scroll every figure into view",
        "run collectReadingMeasure('.reading-column')"
       ]
      },
      "end_state": {
       "must_observe": [
        "`5` figures and `5` decoded images",
        "measure track `672` px",
        "relative asset base `/d/share-e2e-figures/assets`",
        "the same 2 absolute `/article/share-e2e-figures/assets/` srcs as the operator page",
        "band text `2 min · 328 words`",
        "interactive census `[5, 5, 1, 0]`"
       ],
       "must_not_observe": [
        "0 figures on the public page",
        "a width divergence above 5% between the surfaces"
       ]
      }
     },
     {
      "start_ref": "default_world_held_stack",
      "action": {
       "actor": "api_client",
       "steps": [
        "GET each of the 3 document-relative operator srcs with page.request (the context's own cookies)",
        "SELECT fo.id::text, fo.content_hash FROM document_assets da JOIN file_objects fo ON fo.id::text = da.file_object_id::text WHERE da.document_id = '00000000-0000-4000-8000-b0000000000c'",
        "compose records R1-R5 by hand, flush the artifact, and write the side-by-side screenshot"
       ]
      },
      "end_state": {
       "must_observe": [
        "`3` responses `200 image/png` with Cache-Control `private, no-store`",
        "`3` sha256 values equal to Postgres content_hash, including `305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6` for the chart",
        "each of the five gate-step 30-34 records exactly once in the artifact, e.g. `\"measure_px\": {\"operator\": 672, \"public\": 672}, \"within_5_percent\": true, \"wide_breaks_out\": {\"operator\": true, \"public\": true}`",
        "a `.png` of more than `0` bytes at the locked path"
       ],
       "must_not_observe": [
        "a 302, 307 or 401 for an asset fetched with the operator's own cookies",
        "`public` or `max-age` in an operator asset Cache-Control",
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
   "description": "GIVEN empty_world_held_stack is held on the private cluster instead of the default world WHEN the locked run_cmd runs THEN the spec fails before any row click with a message naming `E2E_SEED_MODE=full` and the observed `0` documents; re-holding default_world_held_stack makes the same command pass",
   "flow_ref": "UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str",
   "test_file": "packages/web/e2e/sprint-11/reading-column-parity.spec.ts",
   "test_function": "UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --project=chromium --grep \"UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str\"",
   "test_tier": "e2e",
   "verification_service": "real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411)",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the world check is removed or is a no-op, so the lane measures an empty archive",
      "the check reads the document count from the page instead of Postgres, so a static page passes it",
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
        "a row click recorded in the artifact"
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
   "description": "GIVEN playwright.config.ts carries DESIGN11-002's E2E_READING_GATED testIgnore entry and default_world_held_stack is held WHEN the spec is listed without E2E_READING_GATED, then the locked run_cmd runs THEN without the variable the flow id is listed 0 times; the locked run_cmd runs exactly 1 test and prints `1 passed`",
   "flow_ref": "UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str",
   "test_file": "packages/web/e2e/sprint-11/reading-column-parity.spec.ts",
   "test_function": "UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --project=chromium --grep \"UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str\"",
   "test_tier": "e2e",
   "verification_service": "real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411)",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the E2E_READING_GATED testIgnore entry is missing, so a default collection runs the spec on the webkit iPhone project",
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
        "run `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --project=chromium --list 2>&1 | grep -c 'UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str' || true`"
       ]
      },
      "end_state": {
       "must_observe": [
        "grep count `0` for the flow id without E2E_READING_GATED"
       ],
       "must_not_observe": [
        "the flow id in a default (ungated) listing"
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
        "0 tests run",
        "`2 passed` (a broader selection)"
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
   "description": "GIVEN pre_sprint_overlay serves the pre-sprint /library on 127.0.0.1:8788 over a freshly seeded default world WHEN run_flow.py replays the locked run_cmd with --expect red, then twice without it on the sprint tree THEN the pre-sprint run fails with `@@GATE-EXIT=1@@` at the named locator (row 8's title link, or document-reading-column), sealed at the locked red.log; both sprint-tree runs print PASS",
   "flow_ref": "UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str",
   "test_file": "packages/web/e2e/sprint-11/reading-column-parity.spec.ts",
   "test_function": "UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --project=chromium --grep \"UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str\"",
   "test_tier": "e2e",
   "verification_service": "real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411)",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium on the held Worker (8788) + real origin (14112) + harness D1 session + read-only psql (55411)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the RED is captured with a missing spec or a different command, so it fails for a reason unrelated to the reading column (run_flow's cmd_sha binding rejects it)",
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
        "run `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir <this task's worktree>/.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page --flow UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str --expect red`, which executes the locked run_cmd"
       ]
      },
      "end_state": {
       "must_observe": [
        "run_flow exit code `0` (the expected failure happened)",
        "the red.log trailer `@@GATE-EXIT=1@@`",
        "a named failure in the red.log: row 8's title link or `[data-testid=\"document-reading-column\"]` not found within `15000` ms"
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
        "stop the overlay stack; re-hold the default world from this task's worktree (gate steps 3-4)",
        "run `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir <this task's worktree>/.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page --flow UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str` twice"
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
   "description": "The amended operator-shell policy governs reading-column-parity.spec.ts (exit 0), with [data-testid=\"document-reading-column\"] observed in executable code and every page.goto in the relative `/sign-in` or `/library` form.",
   "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed",
   "maps_to_ac": "AC-1",
   "test_type": "integration"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The coldboot policy governs reading-column-parity.spec.ts (exit 0): the spec carries no `x-holocron-inner-render`, `?theme=`, `.wrangler/state` or dark-class planting; coldboot.json is not edited.",
   "verify": "python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --policy .spec/e2e-policy/coldboot.json --governed",
   "maps_to_ac": "AC-1",
   "test_type": "integration"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The artifact is valid JSON, flushed before the late assertions, and each record of gate steps 30-34 occurs exactly once byte for byte (', ' and ': ' separators, composed by hand, never JSON.stringify of an object).",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --project=chromium --grep \"UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str\"",
   "maps_to_ac": "AC-1",
   "test_type": "e2e"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "Rows are identified by data-document-id and index (row 8 = document 12), never by title; every wait on a sprint-11 surface is bounded at 15s.",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --project=chromium --grep \"UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str\"",
   "maps_to_ac": "AC-4",
   "test_type": "e2e"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The 3 operator asset bytes are fetched with page.request (the context's own cookies) and compared with Postgres content_hash; no curl, no minted cookie.",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --project=chromium --grep \"UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str\"",
   "maps_to_ac": "AC-1",
   "test_type": "e2e"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "LIB11-004",
  "commit_sha": "04ae11f75cf619beab0e382bf5b1bfb9c921e62e",
  "done": "Landed the sprint-11 flow-1 gate lane as packages/web/e2e/sprint-11/reading-column-parity.spec.ts plus reading-column-world.ts (fail-closed default-world oracle, id-and-index row opening, 15s-bounded waits, re-exports of sprint-10 signIn/psqlRows) with an additive require_product_target_any amendment to .spec/e2e-policy/operator-shell-surface.json, evidence under .tmp/LIB11-004/cycle-1..2 and the locked artifact/.png/.red.log/.red store under .tmp/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/e2e-evidence/; the locked run_cmd prints 1 passed on the held default world, AC-2 fails closed on the empty world, gated collection is 1/0, both governed checkers exit 0 with the seven sprint-07..10 operator specs still passing, and AC-4's RED was sealed through run_flow --expect red on the orchestrator overlay followed by two run_flow PASSes (artifact_fresh/surface_ok/coldboot_ok/red_proof_ok all true); merged to main as ad4b757ce.",
  "deviations": [
    "The spec never names the banned interception/injection APIs even in comments (both governed checkers scan raw source including comments), so reading-column-parity.spec.ts:49 phrases the rule as 'no request interception, no injected cookies'.",
    "Beyond the literal WRITE-ALLOWED flat red.log path, run_flow's nested .red store was also force-added (.tmp/sprint-11-.../e2e-evidence/UC-LIB-03/....red) because the dispatch instruction explicitly ordered committing the .red store.",
    "The fixture assigned overlay provisioning to the orchestrator but its checkout arrived without node_modules, D1 state, or lane files, so the fixture's own recipe (pnpm install --frozen-lockfile, npx wrangler d1 migrations apply DB --local, the four file copies) was executed inside /tmp/s11-red-overlay; the overlay was left un-retired for the orchestrator."
  ],
  "concerns": [
    "reading-column-parity.spec.ts:212 duplicates the URL check with a hardcoded http://127.0.0.1:8788 base inside expect(page).toHaveURL — redundant with openRowDocument's path-only waitForURL and the first thing to break if E2E_BASE_URL ever repoints; deleting that one assertion is the safe fix.",
    "reading-column-world.ts:223 locates the click target by role + exact title (the task's own interaction-note form); safe today because the data-document-id and href guards run first, but a future third same-titled document would make the title string load-bearing rather than decorative.",
    "reading-column-world.ts:152 renders 'observed document 12 image nodes = NaN' when the documents row is absent (psql returns zero rows) — it still fails closed, but a coalescing guard would make the wrong-world message readable.",
    "The interactive census inside e2e/fixtures/reading-measure.ts:341 keys on the aria-label 'Link to this section'; if DocumentBody ever renames that label, R5's [5,5,1,0] silently miscounts on both surfaces, and both this lane and gate step 34 lose their meaning.",
    "The artifact is hand-composed to byte-match gate steps 30-34 grep -cF probes, so any refactor that reformats separators or key order breaks the gate greps even when the product is fine."
  ],
  "findings": [
    "The e2e:web hold exits immediately when stdin closes, so 'launch with an open stdin pipe' means literally piping a never-ending writer — (while :; do sleep 3600; done) | pnpm e2e:web --no-playwright --hold — because nohup/setsid backgrounding alone dies with 'hold released (stdin closed)'.",
    "The copy-pasted advisory-lock probe 'select count(*) from pg_locks where locktype=advisory and objid=736251480912' errors with 'OID out of range' (the packed key must split into classid=171, objid=1812073296), and because boot scripts discard that stderr the launcher silently loops forever instead of booting.",
    "e2e_surface_check counts a require_product_target_any match only inside observation windows (an expect(/toBe/toHave marker line plus the next five lines), so a module-top constant like const X = '[data-testid=...]' does not satisfy it — the literal must sit inline within an assertion window.",
    "run_flow --expect red refuses to write any proof when the test source is missing (NO_TEST), so a new lane's pre-implementation RED is only the raw failing run_cmd output, and the sealed gate RED structurally requires the spec on disk plus 8788 serving the wrong product.",
    "The orchestrator's overlay provisioning stopped at the linked checkout: the pre-sprint tree also needed the shared-store pnpm install, a per-checkout D1 migration (wrangler state is per checkout, confirming LIB10-007), and the four lane files before run_flow's cmd_sha-bound command could run against it."
  ],
  "scope_impact": [
    {
      "target": "LIB11-005",
      "found": "reading-column-world.ts now exports the shared default-world oracle readReadingWorld() with the document-18 pins (14 headings, 1 citation) plus FLOW_ARTIFACT paths and signIn/psqlRows re-exports that flow 2 also needs.",
      "change": "LIB11-005 should import readReadingWorld (and the world constants) from reading-column-world.ts instead of re-pinning the default world or duplicating the fail-closed check in citations-and-anchors world code."
    },
    {
      "target": "GATE:UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str",
      "found": "The gate lane is green and merged; /tmp/s11-red-overlay (detached 6163fd2bc, with node_modules and one applied D1 migration) is still on disk and nothing references it anymore.",
      "change": "None for the flow; the orchestrator can retire the overlay whenever convenient."
    }
  ],
  "feedback": [
    "TC-1's prose 'every page.goto in the relative /sign-in or /library form' contradicts the flow's own required cookie-less goto of /d/share-e2e-figures; phrase it as 'operator-surface gotos relative' or simply defer to the governed checker, whose require_any is an ANY and accepts the lane as written.",
    "The overlay dependency was a hidden serialization point: cycle 1 stalled until the coordinator provisioned /tmp/s11-red-overlay, so either provision it before dispatching any flow task that names pre_sprint_overlay, or let the implementer run the fixture's recipe from the start since it is fully specified.",
    "The verify strings embed DATABASE_URL=\"$DATABASE_URL\", which is only runnable in a shell that already exported the private-cluster URL (gate step 1's export); embedding the literal postgres://127.0.0.1:55411/holocron_nonprod would make every AC verify self-contained.",
    "The 15s surface-wait bound cannot fully hold because signIn's waitForURL lives in WRITE-PROHIBITED sprint-10 code with Playwright's default timeout; if the bound matters, say explicitly that imported-helper waits are exempt or allow a parameterized timeout."
  ]
}
```
