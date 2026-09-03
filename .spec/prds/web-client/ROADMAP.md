---
roadmap: 1
project: Holocron Web Client
generated: 2026-08-31T00:00:00Z
prd: .spec/prds/web-client/README.md
sprint_count: 20
commit_horizon: 1
pr_sequencing: true
---

# Sprint Roadmap: Holocron Web Client

## Overview

**Sprints:** 20  (1 committed · 19 provisional)
**Total Tasks:** 17  (committed sprint only; provisional sprints carry a size band)
**Provisional band:** ~176–285 pts across sprints 02–20
**Current Sprint:** none started (Sprint 01 accepted 2026-09-03 — next: Sprint 02)

**Planning specialists (all 9 DELIVERED):** `nextjs-planner` · `trpc-planner` · `cloudflare-workers-planner` · `aisdk-planner` · `betterauth-planner` · `shadcn-ai-elements-planner` · `frontend-designer` · `mastra-planner` · `mcp-planner`. Staged proposals and fusion rounds: `.tmp/kb-sprint-plan/web-client/`.

All nine lenses independently proposed the same sprint 01 — the public reader rendering its figures, with the browser-e2e harness **merged forward into it** rather than as a standalone INFRA sprint. Sprint 01 is the fusion of all nine.

> **PR sequencing enabled.** Lifecycle: 🔵 Planned → 🟠 In flight → 🟣 In review → ✅ Completed → 🔴 Blocked. PR cell required for Completed status. See [`~/Projects/brain/docs/PR-SEQUENCING.md`](~/Projects/brain/docs/PR-SEQUENCING.md) for the full convention.

## Release gates (NOT sprint gates)

The PRD names three criteria as human-gate-only, which **no sprint can turn green**. All nine lenses independently kept them out of every sprint gate. They belong on the release checklist:

| Criterion | UC / AC | Why no sprint can close it |
|---|---|---|
| `T-READ-005` | UC-READ-01 AC-5 | The operator counts identical figures in his own reading column and on the real public URL — a self-report, not an assertion |
| `T-READ-012` | UC-READ-03 AC-2 | A reviewer with no prior context must tell a research write-up from an arbitrary URL by the unfurl card alone — requires a naive human |
| `T-READ-026` | UC-READ-06 AC-4 | The old reader is retired on the real zone with an external poller confirming zero address changes — a cutover event |

`frontend-designer` nominates `T-LIB-019` (side-by-side column parity) and `T-SHARE-016` (share-and-self-check with a real recipient) for the same treatment.

## PRD corrections to make out of band

Neither blocks this roadmap. Both were found by executing code, not reading it.

1. **`10-technical-requirements/11-e2e-testing.md:137`** specifies the blocking reference flow as `GET /d/e2e-share-token-...0001` — a token `isOriginShareToken()` can never resolve. `11-e2e-testing-criteria.md` uses `share-e2e-*` instead. The two files disagree; the criteria file is right.
2. **`share-e2e-legacy`** (`T-READ-023`, "tokens minted before the rewrite") must be a bare uuid or `mcp-<uuid>` — a legacy fixture named `share-e2e-legacy` exercises the post-rewrite branch and proves nothing.
3. **`packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json`** is labelled `"kind": "immutable-pre-freeze-article-baseline"` and warns against rewriting `expected`, but `sprint29-soak-flip.test.ts` asserts only `provenance.kind` — its `sha256`, `byteLength` and `shareToken` are compared to nothing. That mislabelling cost one planning round and two wrong sizings. One clarifying comment fixes it; it belongs to whoever next touches the sprint29 suite.

## Known defect in this roadmap

Two of sprint 01's 33 test steps invoke a test suite rather than the product — the mk6 integration-test step and the `document-body-golden` step. `mastra-planner` ruled during fusion that a wholesale suite invocation is not a legal human-gate observable, and declined to add one for exactly this reason. Both tasks stay covered by other steps, so removing them costs no coverage. **Approved to land as written**; `/kb-sprint-tasks-plan` re-runs the commit-scoped checks at expansion and should resolve them there.

## Sprint Sequence

| # | Milestone | Sprint | Gate | Tasks | Dependencies | Status | Branch | PR |
|---|-----------|--------|------|-------|--------------|--------|--------|----|
| 1 | — | [Sprint 01: A shared document renders every figure it carries](#sprint-01-public-reader-renders-its-figures) | Five figures render in full, none cropped, to a logged-out stranger | 17 | — | ✅ Accepted | main | — (landed on main) |
| 2 | — | [Sprint 02: The public page follows the reader's own colour scheme](#sprint-02-cold-reader-lands-on-a-light-page) | Phone in light mode gets a light page | ~4 | Sprint 01 | 🔵 Planned | — | — |
| 3 | — | [Sprint 03: A section of a long document is addressable by link](#sprint-03-deep-link-into-a-long-document) | Copied heading anchor lands a second reader on that section | ~5 | Sprints 01, 02 | 🔵 Planned | — | — |
| 4 | — | [Sprint 04: A share link previews as a research write-up before it is opened](#sprint-04-a-pasted-link-unfurls-with-a-hero-image) | og:image resolves to a 200 image | ~4 | Sprint 01 | 🔵 Planned | — | — |
| 5 | — | [Sprint 05: A withdrawn document is explained calmly and cached at the edge](#sprint-05-a-revoked-link-stops-reaching-the-device) | 20 visits to a dead link produce one origin hit | ~4 | Sprint 01 | 🔵 Planned | — | — |
| 6 | — | [Sprint 06: Every share link already in circulation keeps working, now with figures](#sprint-06-cut-the-public-hostname-over) | A pre-rewrite token resolves on the new reader with figures | ~4 | Sprints 01, 05 | 🔵 Planned | — | — |
| 7 | — | [Sprint 07: The operator signs in once and reaches his own library](#sprint-07-sign-in-and-see-the-real-archive) | Sign in, land on /library listing 17 seeded documents | ~9 | Sprint 01 | 🔵 Planned | — | — |
| 8 | — | [Sprint 08: An unreachable device is named, not rendered as an empty archive](#sprint-08-the-device-is-asleep-and-the-app-says-so) | Stopped device names itself instead of an empty archive | ~4 | Sprint 07 | 🔵 Planned | — | — |
| 9 | — | [Sprint 09: Hybrid search answers a remembered fragment](#sprint-09-find-a-document-from-a-half-remembered-phrase) | An 11-word verbatim phrase returns its document first | ~4 | Sprint 07 | 🔵 Planned | — | — |
| 10 | — | [Sprint 10: Filter chips cut the archive down to the row he wants](#sprint-10-narrow-the-archive-with-filter-chips) | A category chip narrows to exactly the Postgres set | ~4 | Sprint 09 | 🔵 Planned | — | — |
| 11 | — | [Sprint 11: The operator's reading column is the stranger's page](#sprint-11-read-a-document-in-the-calm-column) | Same figure count and column width on both surfaces | ~4 | Sprints 01, 07 | 🔵 Planned | — | — |
| 12 | — | [Sprint 12: One document, one link, verified before it is sent](#sprint-12-publish-a-document-and-hand-over-one-link) | Share toggle surfaces the real public URL in the same view | ~4 | Sprint 11 | 🔵 Planned | — | — |
| 13 | — | [Sprint 13: What is public under his name is answerable by scanning](#sprint-13-scan-what-is-public-across-the-library) | Rows marked public equal the is_public set exactly | ~4 | Sprint 12 | 🔵 Planned | — | — |
| 14 | — | [Sprint 14: Revocation is one click and a stated bound](#sprint-14-take-a-share-back-inside-sixty-seconds) | Unshared link serves the withdrawn page within 60s | ~5 | Sprints 05, 12 | 🔵 Planned | — | — |
| 15 | — | [Sprint 15: The agent answers and executes with no approval ladder](#sprint-15-ask-the-agent-and-watch-it-execute) | A collapsed tool line names a tool the device log confirms ran | ~10 | Sprint 07 | 🔵 Planned | — | — |
| 16 | — | [Sprint 16: The carried-over command surface is one keystroke away](#sprint-16-slash-commands-from-any-screen) | Cmd-K from /library dispatches a turn with its argument intact | ~4 | Sprint 15 | 🔵 Planned | — | — |
| 17 | — | [Sprint 17: The transcript is a trustworthy record](#sprint-17-one-card-per-record) | 20 turns producing 6 records render exactly 6 cards | ~6 | Sprint 15 | 🔵 Planned | — | — |
| 18 | — | [Sprint 18: A twenty-minute run is a device job, not a held request](#sprint-18-dispatch-a-long-research-run) | Card carries the session id Postgres reports, within 2s | ~6 | Sprints 15, 16, 17 | 🔵 Planned | — | — |
| 19 | — | [Sprint 19: A lost connection does not lose the record of the turn](#sprint-19-an-interrupted-turn-says-so) | Mid-stream reload leaves a persisted interrupted marker | ~4 | Sprints 15, 17 | 🔵 Planned | — | — |
| 20 | — | [Sprint 20: The reading column's one AI affordance](#sprint-20-ask-about-the-passage-in-front-of-you) | Selected sentence arrives quoted verbatim in Chats | ~6 | Sprints 11, 15 | 🔵 Planned | — | — |

The `Milestone` cell links to the GitHub Milestone titled `sprint-{NN}`. All are `—` until `/sprint-plan` creates them.

---

## Per-Sprint Details

### Sprint 01: A shared document renders every figure it carries
<a id="sprint-01-public-reader-renders-its-figures"></a>

**Sequence:** 1
**Timeline:** Phase 1
**Status:** ✅ Accepted (2026-09-03)
**Fidelity:** committed
> Status-Note: Accepted by the operator. Machine gate verdict was blocked solely on the three D7 wiring-gap steps (9/32/33 — wholesale test suites); all 30 executed product steps passed, 0 failures. See `tasks/sprint-01-…/GATE-RESULTS.md`.
**Proposed by:** fused from all nine lenses — `nextjs-planner` (assembly + token ruling) · `mastra-planner` (device slice + retoken ruling) · `cloudflare-workers-planner` (edge slice + boundary-module ruling) · `frontend-designer` (figure + grid) · `trpc-planner` · `mcp-planner` · `betterauth-planner` · `shadcn-ai-elements-planner` · `aisdk-planner`
**Milestone:** —
**Branch:** —
**PR:** —

#### Human Testing Gate

**Gate:** A stranger with no login opens `https://<built-worker>/d/share-e2e-figures` and sees all five of that document's figures rendered in full, none of them cropped.
**Entrypoint:** The public reader page `/d/<token>` served by the built `packages/web` Cloudflare Worker (vinext build + `wrangler dev --local`, booted by `pnpm e2e:web`), opened in a fresh private browser window with no login — the same route and URL shape `docs.holocrnlib.com/d/<token>` serves in production. A raw `curl` of that same URL is the headless observation of the same surface.
**Before:** The only way to reach that route today is `pnpm web:dev`; `packages/web` has no `wrangler.jsonc` and nothing that produces a worker artifact, so no real response header can be observed anywhere. The route renders `app/(public)/d/[token]/page.tsx`, whose `getPublicDocument()` returns a hardcoded stub, so the page paints "Untitled" and "This document has no content yet." with ZERO figures. There is no `/d/<token>/assets/<id>` route. The origin's `GET /article/:shareToken` calls `articleHtml()` unconditionally (`hono-app.ts:160`), so a Server Component rendering markdown has nothing to start from. `seed:e2e` creates 17 public documents and zero `document_assets`, and no token named `share-e2e-figures` exists at all. Separately `Figure.tsx`'s img carries `object-cover`, which crops rather than contains, and it emits `[grid-column:full]` against a `grid-template-columns` that defines no such line name — so even once bytes arrive, a wide chart would render cropped and would not break the measure. There is no `@playwright/test`, cypress or puppeteer in any workspace `package.json`; `.e2e/` holds only `maestro/`.
**Demonstrates:** UC-READ-01

**Test Steps:** *(33 — count governed by coverage; each runnable by a stranger verbatim)*

1. From the repo root run `pnpm install`, then `cd packages/web && pnpm exec playwright install chromium webkit` — both exit 0, and `pnpm exec playwright --version` prints a version string.   `exercises: WEB-008`
2. With Postgres running and `DATABASE_URL` pointing at a non-production database, run `pnpm seed:e2e --json` from the repo root — the JSON report contains `"documents": 17` and `"document_assets": 3`.   `exercises: PLAT-001, PLAT-002`
3. Run `psql "$DATABASE_URL" -c "SELECT share_token FROM documents WHERE share_token LIKE 'share-e2e%' ORDER BY 1"` — prints exactly two rows, `share-e2e-figures` and `share-e2e-plain`.   `exercises: PLAT-001`
4. Run `psql "$DATABASE_URL" -c "SELECT count(*) FROM documents WHERE share_token = 'mcp-00000000-0000-4000-8000-b0000000000a'"` — prints 1, confirming a fixture exists on the production token shape `share_document` actually mints.   `exercises: PLAT-001`
5. Run `psql "$DATABASE_URL" -c "SELECT count(*) FROM documents WHERE share_token = 'e2e-share-token-00000000-0000-4000-8000-000000000001'"` — prints 1, confirming the mk6 cutover gate's frozen comparator token was left untouched.   `exercises: PLAT-001`
6. Run `psql "$DATABASE_URL" -c "SELECT count(*) FROM document_assets a JOIN documents d ON d.id::text = a.document_id WHERE d.share_token = 'share-e2e-figures'"` — prints 3.   `exercises: PLAT-002`
7. Start the origin with `bun packages/platform/src/index.ts`, then run `curl -s -H 'Accept: application/json' http://127.0.0.1:4111/article/share-e2e-figures | jq -r '.content' | grep -o '!\[' | wc -l` — prints 5.   `exercises: PLAT-003, PLAT-002`
8. Run the same URL with no Accept header: `curl -s http://127.0.0.1:4111/article/share-e2e-figures | head -1` — prints `<!DOCTYPE html>`, proving the incumbent HTML branch the old standalone reader and the mk6 cutover baseline depend on is still alive.   `exercises: PLAT-003`
9. Run `pnpm test:integration` filtered to the mk6 cutover article baseline — it passes.   `exercises: PLAT-001, PLAT-003`   ⚠️ *see "Known defect" above — invokes a suite rather than the product*
10. Run `npx vinext check` with cwd `packages/web` — exits 0 and reports no unsupported feature for this app's shape.   `exercises: WEB-001`
11. Run `pnpm --filter @holocron/web build:worker`, then `pnpm --filter @holocron/web dev:worker`, and in a second shell run `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8788/d/share-e2e-figures` — prints 200.   `exercises: WEB-001, WEB-002, WEB-003, WEB-004`
12. Open `http://127.0.0.1:8788/d/share-e2e-figures` in a fresh private browser window — the article body shows 5 images, every one showing its full frame with nothing sliced off the edges, and none a broken-image placeholder.   `exercises: WEB-004, WEB-006, WEB-005, DESIGN-002, PLAT-002, PLAT-003`
13. In that page's DevTools console run `[...document.images].filter(i => i.naturalWidth === 0).length` — prints 0.   `exercises: WEB-006, WEB-004`
14. On that page press Cmd-F and search for the two characters `![` — the browser reports 0 matches, and Cmd-F for `href="#"` in View Source reports 0 matches.   `exercises: WEB-004, WEB-005`
15. In DevTools console run `const w=document.querySelector('figure[data-full-bleed]'); [w.getBoundingClientRect().width > document.querySelector('.measure').getBoundingClientRect().width]` — prints `[true]`, proving the wide chart actually breaks the reading measure.   `exercises: DESIGN-004`
16. In DevTools console run `[...document.images].map(i => Math.abs((i.naturalWidth/i.naturalHeight) - (i.getBoundingClientRect().width/i.getBoundingClientRect().height)) < 0.02)` — prints an array of 5 `true` values, proving every figure is contained and not cropped to fill.   `exercises: DESIGN-002`
17. In DevTools console run `document.querySelectorAll('figure figcaption').length` — prints 5, and each caption's text matches the caption written in the seeded markdown for that figure.   `exercises: DESIGN-002, PLAT-002`
18. Temporarily rename one seeded blob on disk under the blob root, hard-reload the page — that figure's slot shows the "(image unavailable)" fallback in the document's own typography, and the other four still render; restore the blob afterwards.   `exercises: DESIGN-002, WEB-006`
19. Confirm a seeded document with no assets is unaffected and the pipeline invents no figures: `curl -s http://127.0.0.1:8788/d/share-e2e-plain | grep -c '<img'` — prints 0, and `curl -s http://127.0.0.1:8788/d/share-e2e-plain | grep -c 'Seeded e2e document'` prints 1.   `exercises: PLAT-001, PLAT-002`
20. In DevTools Network filter on `assets/` and reload — exactly 3 requests to `/d/share-e2e-figures/assets/<id>` appear, each status 200 with a content-type beginning `image/`.   `exercises: WEB-006`
21. In DevTools Network select the `/d/share-e2e-figures` document request — its `cache-control` response header reads exactly `public, max-age=60, s-maxage=60`.   `exercises: WEB-007`
22. On that same document request, read the `cloudflare-cdn-cache-control` response header — it reads exactly `max-age=60`.   `exercises: WEB-007`
23. Run `curl -si http://127.0.0.1:8788/d/share-e2e-figures | grep -ci -e '^set-cookie' -e '^vary'` — prints 0.   `exercises: WEB-007, WEB-003`
24. Fetch the page with no JavaScript at all: `curl -s http://127.0.0.1:8788/d/share-e2e-figures | grep -o '<img' | wc -l` — prints 5.   `exercises: WEB-004, UI-003`
25. Load the same URL in a browser profile with JavaScript disabled — the 5 figures still render and the page carries no console error; then run `grep -rL 'error.tsx' <(grep -rl 'use client' 'packages/web/app/(public)')` — prints nothing, proving `error.tsx` is the only client-tainted file in the public tree.   `exercises: UI-003`
26. Run `pnpm --filter @holocron/web test -- document-body-golden` — the golden-file corpus passes, and its snapshot shows the sanitiser preserved `width`, `height` and `title` on every img element.   `exercises: WEB-005`   ⚠️ *see "Known defect" above — invokes a suite rather than the product*
27. Run `grep -rc 'CF_ACCESS_CLIENT' packages/web/.next/static packages/web/.vinext 2>/dev/null | grep -v ':0' | wc -l` — prints 0, proving the Access service token reached no client-shipped bundle.   `exercises: WEB-003`
28. Request a token that was never minted: `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8788/d/share-e2e-neverminted` — prints 404.   `exercises: WEB-002, WEB-004`
29. Request a path-traversal token: `curl -s -o /dev/null -w '%{http_code}\n' 'http://127.0.0.1:8788/d/..%2F..%2Fapi%2Fdocuments'` — prints 404.   `exercises: WEB-002, SEC-001`
30. Watch the origin terminal from step 7 while repeating the traversal request from step 29 — no new `GET /article/` line is printed, proving the origin fetch was never constructed.   `exercises: SEC-001, WEB-003`
31. Take one asset id observed in the Network panel and request it under the other seeded token: `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8788/d/share-e2e-plain/assets/<that-id>` — prints 404.   `exercises: SEC-001, WEB-006, PLAT-001`
32. From a clean checkout with only Postgres running, run `pnpm install` then `pnpm e2e:web` from the repo root with no servers started by hand — it exits 0 and its summary reports 0 failed and 0 skipped.   `exercises: WEB-009, WEB-010, SEC-001, UI-003, WEB-008`
33. Point the harness at a plain static server instead of the built worker: `E2E_BASE_URL=http://127.0.0.1:9999 pnpm e2e:web` with `python3 -m http.server 9999` running — it exits non-zero within 10 seconds printing that the target is not a Next-on-Workers build, and runs zero specs. Then kill the origin process and run `pnpm e2e:web` again — it exits non-zero printing a named preflight remedy naming the unreachable origin and the command to start it, not a stack trace. Finally push the branch and open the GitHub Actions run for `e2e-web` — the job installs browsers from cold, runs the same `pnpm e2e:web`, and reports 0 failed and 0 skipped.   `exercises: WEB-009`

**Dark tasks:** none

#### Tasks

| ID | Title | Agent | Points | Wave | Status |
|----|-------|-------|--------|------|--------|
| PLAT-001 | Retoken documents 10, 11 and 12; leave the frozen cutover comparator alone | mastra-implementer | 2 | A | ✅ Completed |
| PLAT-003 | Content-negotiate `GET /article/:shareToken` to JSON, HTML branch untouched | mastra-implementer | 2 | A | ✅ Completed |
| WEB-001 | `vinext check` + wrangler config; `packages/web` builds and serves as a real Worker | cloudflare-workers-implementer | 5 | A | ✅ Completed |
| WEB-002 | Faithful share-token validator lift into the public tree | betterauth-implementer | 2 | A | ✅ Completed |
| DESIGN-002 | Figure treatment: contain never cover, three-tier captions, unavailable fallback | frontend-designer | 3 | A | ✅ Completed |
| DESIGN-004 | Define the named-track reading grid so full-bleed actually breaks the column | frontend-designer | 3 | A | ✅ Completed |
| PLAT-002 | Attach real image assets to seeded document 12 | mastra-implementer | 3 | B | ✅ Completed |
| WEB-003 | CF Access origin client + server-only credential boundary (`lib/env.server.ts`) | betterauth-implementer | 3 | B | ✅ Completed |
| WEB-007 | Cache and privacy headers + `proxy.ts` positive-allowlist matcher | cloudflare-workers-implementer | 3 | B | ✅ Completed |
| WEB-008 | Provision Playwright for the web surface | nextjs-implementer | 2 | B | ✅ Completed |
| WEB-004 | Wire `/d/[token]` to the real origin document and its not-found branch | nextjs-implementer | 3 | C | ✅ Completed |
| WEB-005 | Pin the sanitiser schema with a golden-file corpus | nextjs-implementer | 3 | C | ✅ Completed |
| WEB-006 | Public asset Route Handler at `/d/[token]/assets/[id]` | nextjs-implementer | 5 | C | ✅ Completed |
| WEB-009 | Turnkey `pnpm e2e:web` cold-booting the whole stack, fail-closed on target | nextjs-implementer | 8 | C | ✅ Completed |
| UI-003 | Guard the public tree against client-JavaScript regression | shadcn-ai-elements-implementer | 2 | D | ✅ Completed |
| SEC-001 | Prove a hostile token never reaches the origin | security-reviewer | 2 | D | ✅ Completed |
| WEB-010 | The reference-flow spec: figures survive a cold boot | nextjs-implementer | 5 | E | ✅ Completed |

**Waves:** A(6) → B(4) → C(4) → D(2) → E(1) — 5 waves over 17 tasks · 56 points · 0 dark

#### Next Sprint Tasks

Generated by `/kb-sprint-tasks-plan` on 2026-08-31T23:01:21Z

- DESIGN-002-figure-treatment-contain-never-cover-three-tier-captions-unavailable-fallback.md
- DESIGN-004-define-the-named-track-reading-grid-so-full-bleed-actually-breaks-the-column.md
- PLAT-001-retoken-documents-10-11-and-12-leave-the-frozen-cutover-comparator-alone.md
- PLAT-002-attach-real-image-assets-to-seeded-document-12.md
- PLAT-003-content-negotiate-get-article-sharetoken-to-json-html-branch-untouched.md
- SEC-001-prove-a-hostile-token-never-reaches-the-origin.md
- UI-003-guard-the-public-tree-against-client-javascript-regression.md
- WEB-001-vinext-check-wrangler-config-packages-web-builds-and-serves-as-a-real-worker.md
- WEB-002-faithful-share-token-validator-lift-into-the-public-tree.md
- WEB-003-cf-access-origin-client-server-only-credential-boundary-lib-env-server-ts.md
- WEB-004-wire-d-token-to-the-real-origin-document-and-its-not-found-branch.md
- WEB-005-pin-the-sanitiser-schema-with-a-golden-file-corpus.md
- WEB-006-public-asset-route-handler-at-d-token-assets-id.md
- WEB-007-cache-and-privacy-headers-proxy-ts-positive-allowlist-matcher.md
- WEB-008-provision-playwright-for-the-web-surface.md
- WEB-009-turnkey-pnpm-e2e-web-cold-booting-the-whole-stack-fail-closed-on-target.md
- WEB-010-the-reference-flow-spec-figures-survive-a-cold-boot.md

#### Load-bearing decisions carried from fusion

- **Token grammar — RETOKEN, do not widen** (`mastra-planner` ruling; `nextjs-planner` withdrew its widen proposal). The seeder's `e2e-share-token-<uuid>` is rejected by `isOriginShareToken()`, so every seeded document 404s today. The decisive argument: widening only `packages/web` creates **two live grammars** during the UC-READ-06 cutover window, when both readers serve — a token resolving on one and 404ing on the other is the exact silent, indistinguishable-from-revocation failure CAP-AUTH-02 exists to prevent, reintroduced by the mitigation. Three documents move to the existing grammar; document 1 is untouched; document 10 lands on the production `mcp-<uuid>` shape so the suite covers the branch real links take.
- **Boundary modules — 3-file split** (`cloudflare-workers-planner` ruled against its own flat design): `lib/share-token.ts` (pure grammar, zero I/O) + `lib/env.server.ts` (the one server-only credential accessor) + `lib/public-reader/origin.ts` (the orchestrator). Keeps the CI-grep blast radius on the highest-value secret as narrow as possible.
- **The broken-image fallback is CSS, never `onError`** (`frontend-designer`). An `onError` handler would force `"use client"` into the public tree, re-tainting `Figure` exactly as BLK-08 did once, and trip UI-003's own guard. UI-003 must land **before or with** DESIGN-002.
- **`Figure`'s enlarge already works** (`trpc-planner` found it; `frontend-designer` confirmed and narrowed its own task). Native `popover`, zero client JS — only two CSS bound fixes remain.
- **`rehypeAssetUrls` is NOT built.** Three lenses proposed it; `DocumentBody`'s existing `resolveAssetSrc` already does the job. What was missing was a pin, so WEB-005 keeps the golden corpus at 3 points rather than 8 for a second implementation of a working one-liner.
- **Free canary** (`mastra-planner`): step 30's `curl` sends no `Origin` header, so it is already a no-Origin probe against the MCP gateway. If an SDK bump tightens the guard `mcp-planner` found (`if (originHeader && !allowed)`), sprint 01 reddens before sprint 15's chat chain is built. Keep and annotate that step.
- **CLS gap left open honestly** (`frontend-designer`): `--figure-ratio` needs publish-time asset metadata that does not exist, so late-loading figures shift text. Do **not** close it with a dimension heuristic — unpredictable preview is the failure class this PRD exists to end.

#### Dependencies

- Blocks: Sprints 02, 03, 04, 05, 06, 07
- Dependent on: None

#### PRD Coverage

`README` · `00-overview` · `01-scope` · `03-functional-groups` · `06-uc-read` (UC-READ-01) · `10-technical-requirements/04-api-design` · `06-external-dependencies` · `07-ui-infrastructure` · `08-technical-risks` · `09-capability-chains` · `10-routing` · `11-e2e-testing` · `11-e2e-testing-criteria`

#### Capability Coverage

- **CAP-EDGE-01**: shared document renders completely within a bounded latency; the 60s cache-header pair on the page and asset routes
- **CAP-AUTH-02**: a stranger with no cookies gets the complete document, images included, having handed over no identity
- **CAP-AUTH-05**: a hostile share token cannot make the Worker call a privileged origin path with the CF Access service token attached

---

### Sprint 02: The public page follows the reader's own colour scheme
<a id="sprint-02-cold-reader-lands-on-a-light-page"></a>

**Sequence:** 2 · **Timeline:** Phase 1 · **Status:** 🔵 Planned · **Fidelity:** provisional
**Proposed by:** `nextjs-planner` · `frontend-designer` · `mastra-planner`
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** A stranger opening the seeded long document at 390×844 with the operating system set to light mode gets a visibly light page — white background, dark text — with no dark treatment anywhere on it.
**Entrypoint:** The public reader page `/d/share-e2e-long` opened in a phone-sized browser (390×844) with `prefers-color-scheme: light`, no login.
**Before:** `prefers-color-scheme` handling on the public tree has never been exercised against a real rendered document, because until sprint 01 the route rendered a hardcoded stub with no body. A planted `localStorage theme=dark` or `?theme=dark` has never been tested against it.
**Demonstrates:** UC-READ-02

**Sizing (provisional):** ~4 items · ~8–13 pts — the components are already built and verified; the work is a seeded long-form fixture, a token-drift audit, and a multi-emulation spec — no new surface.

> Test steps and the task table are authored when this sprint becomes next (`/kb-sprint-tasks-plan`), against the codebase as it is then. See [`COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Dependencies
- Blocks: Sprint 03 · Dependent on: Sprint 01

#### PRD Coverage
`06-uc-read` (UC-READ-02) · `10-technical-requirements/07-ui-infrastructure` · `11-e2e-testing-criteria`

#### Capability Coverage
- **CAP-AUTH-02**: the no-identity contract holds on a phone in light mode

---

### Sprint 03: A section of a long document is addressable by link
<a id="sprint-03-deep-link-into-a-long-document"></a>

**Sequence:** 3 · **Timeline:** Phase 1 · **Status:** 🔵 Planned · **Fidelity:** provisional
**Proposed by:** `nextjs-planner` · `frontend-designer` · `trpc-planner` · `cloudflare-workers-planner`
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** A recipient copies the anchor on the seeded long document's "Latency under batch load" heading, opens the copied URL in a second browser with no history, and lands with that heading scrolled into the first screen.
**Entrypoint:** The public reader page `/d/share-e2e-long` at 1440px, then the copied URL opened in a fresh browser context.
**Before:** `HeadingAnchor` is built but handles h2 only, its slug algorithm in `DocumentBody` diverges from the origin's own slugger (risk 48, blocking before this renders live already-published links), no clipboard write is wired to it, and nothing verifies a `#hash` lands anywhere.
**Demonstrates:** UC-READ-04

**Sizing (provisional):** ~5 items · ~8–13 pts — the slug port is the real risk (it must match an algorithm already baked into circulating links); the rest is wiring on built components.

> Also carries the `share-e2e-legacy` fixture-name correction: a "pre-rewrite token" fixture must be a bare uuid or `mcp-<uuid>`, not `share-e2e-legacy`.

#### Dependencies
- Blocks: — · Dependent on: Sprints 01, 02

#### PRD Coverage
`06-uc-read` (UC-READ-04) · `10-technical-requirements/08-technical-risks` (risk 48) · `11-e2e-testing-criteria`

#### Capability Coverage
- **CAP-EDGE-01**: heading anchors resolve identically on both mounts of the shared renderer

---

### Sprint 04: A share link previews as a research write-up before it is opened
<a id="sprint-04-a-pasted-link-unfurls-with-a-hero-image"></a>

**Sequence:** 4 · **Timeline:** Phase 1 · **Status:** 🔵 Planned · **Fidelity:** provisional
**Proposed by:** `nextjs-planner` · `frontend-designer` · `shadcn-ai-elements-planner` · `cloudflare-workers-planner`
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** A crawler fetching the seeded share URL receives an `og:image` whose URL returns HTTP 200 with a content-type beginning `image/` and a non-zero body length.
**Entrypoint:** Raw HTTP against the public reader page — `curl` with a Slackbot user-agent to `/d/share-e2e-figures`, then `curl` of the `og:image` URL it advertises.
**Before:** No `opengraph-image` route exists in `packages/web/app` at all. `UnfurlCard.tsx` is a Tailwind/DOM preview built for pixel review only; Satori renders inline styles and ignores Tailwind classes, so it cannot be wired into an `ImageResponse` as it stands. Nothing today emits `og:image` for a Next-served `/d/<token>`.
**Demonstrates:** UC-READ-03

**Sizing (provisional):** ~4 items · ~8–13 pts — the Satori rewrite is a genuine rebuild of an existing component under a different rendering model, plus a new image route and a metadata contract.

> `frontend-designer`: the withdrawn unfurl variant is a **confidentiality** behaviour, not cosmetic — without it a revoked link keeps leaking its title through a chat client's cached unfurl. The hero must come from the same markdown rewrite pass that emits body `img src`, or `og:image` can point at an asset the page cannot serve.

#### Dependencies
- Blocks: — · Dependent on: Sprint 01

#### PRD Coverage
`06-uc-read` (UC-READ-03) · `10-technical-requirements/07-ui-infrastructure` · `11-e2e-testing-criteria`

#### Capability Coverage
- **CAP-EDGE-01**: the unfurl path is ungated and edge-cacheable

---

### Sprint 05: A withdrawn document is explained calmly and cached at the edge
<a id="sprint-05-a-revoked-link-stops-reaching-the-device"></a>

**Sequence:** 5 · **Timeline:** Phase 1 · **Status:** 🔵 Planned · **Fidelity:** provisional
**Proposed by:** `nextjs-planner` · `cloudflare-workers-planner` · `frontend-designer` · `mcp-planner`
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** Twenty repeat visits to a share link revoked through the real platform API produce exactly one `GET /article/` entry in the device's origin access log.
**Entrypoint:** The public reader page `/d/<revoked-token>` on the built Worker, requested 20 times from a script after the first request warms the cache, with the origin's access log tailing.
**Before:** Nothing in `packages/web` writes a response to `caches.default` at any status, so every visit to a dead link would reach the device. `not-found.tsx` renders calm copy but nothing guarantees the response carries HTTP status 404 — and the edge caches on status, so a 200 carrying 404-shaped content would be cached as a valid document and revocation would quietly do nothing.
**Demonstrates:** UC-READ-05

**Sizing (provisional):** ~4 items · ~5–8 pts — one caching mechanism plus copy and two specs; the page markup already exists.

> `frontend-designer`: the withdrawn page must NOT compose `EmptyState`, which imports a client-tainted button — this is the highest-traffic surface in the product. `T-READ-020` asks a cold reviewer to say *unprompted* that the author withdrew it; "no longer shared" next to a generic share glyph reads at least as easily as an expired link.

#### Dependencies
- Blocks: Sprint 06 · Dependent on: Sprint 01

#### PRD Coverage
`06-uc-read` (UC-READ-05) · `10-technical-requirements/10-routing` · `11-e2e-testing-criteria`

#### Capability Coverage
- **CAP-EDGE-01**: negative caching keeps revocation cheap instead of hammering a sleeping device

---

### Sprint 06: Every share link already in circulation keeps working, now with figures
<a id="sprint-06-cut-the-public-hostname-over"></a>

**Sequence:** 6 · **Timeline:** Phase 2 · **Status:** 🔵 Planned · **Fidelity:** provisional
**Proposed by:** `nextjs-planner` · `cloudflare-workers-planner` · `mcp-planner`
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** A share token minted before the rewrite, fetched at `https://docs.holocrnlib.com/d/<token>`, returns that same document rendered by the new Next worker with its figures loaded.
**Entrypoint:** `https://docs.holocrnlib.com/d/<pre-rewrite-token>` opened in a browser with no login, on the real Cloudflare zone.
**Before:** `docs.holocrnlib.com` is served by the `holocron-docs-reader` Worker. It proxies origin HTML, routes only `^/d/<token>$` with no assets subpath, and its markdown path has no image rule — so every figure is dropped today at this hostname.
**Demonstrates:** UC-READ-06

**Sizing (provisional):** ~4 items · ~8–13 pts — a live-zone cutover with a decommission and an external poll window; the code is already built, the risk is operational.

> **`UC-READ-06 AC-4` is a RELEASE gate, not this sprint's gate.** `cloudflare-workers-planner`: cutover must not precede UC-READ-03 and UC-READ-05 parity, or retiring the old reader regresses those paths on the production hostname. Also carries `MCP-004` — binding `share_document`'s promised URL string to `PUBLIC_DOCS_ORIGIN` so the description and the returned `shareUrl` cannot drift.

#### Dependencies
- Blocks: — · Dependent on: Sprints 01, 05

#### PRD Coverage
`06-uc-read` (UC-READ-06) · `10-technical-requirements/04-api-design` · `11-e2e-testing-criteria`

#### Capability Coverage
- **CAP-EDGE-01**: URL shape preserved exactly across the cutover
- **CAP-BFF-04**: `shareUrl` passed through verbatim, never constructed

---

### Sprint 07: The operator signs in once and reaches his own library
<a id="sprint-07-sign-in-and-see-the-real-archive"></a>

**Sequence:** 7 · **Timeline:** Phase 2 · **Status:** 🔵 Planned · **Fidelity:** provisional
**Proposed by:** `nextjs-planner` · `betterauth-planner` · `trpc-planner` · `mastra-planner` · `cloudflare-workers-planner`
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** An operator signs in at `/sign-in` with the seeded credential and reaches `/library` listing all 17 seeded documents by title.
**Entrypoint:** The operator web app — `/sign-in` then `/library`, from a clean browser context with no cookies.
**Before:** There is no auth of any kind: no BetterAuth mount, no `/api/auth` route, no session store. `packages/platform` contains zero tRPC router or procedure files, so no operator data path exists. `SignInScreen`, `LibraryScreen`, `AppShell` and `NavRail` are all built but rendered from `TODO(data-wiring)` placeholder props, and `/library` shows fabricated rows regardless of what the device holds.
**Demonstrates:** UC-SHELL-01

**Sizing (provisional):** ~9 items · ~21–34 pts — two systems that do not exist at all (the auth store plus the entire tRPC BFF) on top of an unresolved infrastructure question; expect this to split at commit time.

> **PRD contradiction to settle first** (`betterauth-planner`): `T-SHELL-001` says "real BetterAuth against real Postgres", but CAP-AUTH-01, `02-system-components.md` and risk 3 all say D1 — device Postgres has no TCP path from the Worker. The test-spec line is stale and should be corrected, not implemented. Also carries FR-BFF-13, a `web` scope on the device's scoped-key middleware so the BFF is independently revocable from the mobile key.

#### Dependencies
- Blocks: Sprints 08, 09, 11, 15 · Dependent on: Sprint 01

#### PRD Coverage
`08-uc-shell` (UC-SHELL-01) · `10-technical-requirements/02-system-components` · `04-api-design` · `08-technical-risks`

#### Capability Coverage
- **CAP-AUTH-01**: one sign-in reaches the cockpit whether or not the device is awake
- **CAP-AUTH-03**: operator data unreadable without a session, even if the guard is wrong
- **CAP-AUTH-04**: sign-out ends the session with a stated bound

---

### Sprint 08: An unreachable device is named, not rendered as an empty archive
<a id="sprint-08-the-device-is-asleep-and-the-app-says-so"></a>

**Sequence:** 8 · **Timeline:** Phase 2 · **Status:** 🔵 Planned · **Fidelity:** provisional
**Proposed by:** `nextjs-planner` · `trpc-planner` · `mastra-planner` · `frontend-designer`
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** With the device platform process stopped and its tunnel closed, an operator opening `/library` sees copy naming the device as not answering instead of the empty-archive copy.
**Entrypoint:** The operator web app at `/library`, signed in, with the device platform genuinely stopped (never by disconnecting the host from the network).
**Before:** `DeviceUnreachableBanner` and `DeviceStatusIndicator` are built but nothing drives them: there is no `device.status` procedure and no tRPC surface, so `/library` cannot distinguish a sleeping device from an empty archive and renders placeholder rows either way.
**Demonstrates:** UC-SHELL-02

**Sizing (provisional):** ~4 items · ~8–13 pts — one new procedure with a distinct timeout policy plus wiring into two already-built surfaces.

> `mastra-planner` FINDING-08: today's `/health` runs Postgres, LLM-fleet, queue, zero-cache and observability probes in one request and reports `degraded` whenever the local inference fleet is simply not started — its normal resting state. A cheap liveness route is needed so "asleep" is distinguishable from "fleet not started". `T-SHELL-010` (real machine sleep) is a RELEASE gate.

#### Dependencies
- Blocks: — · Dependent on: Sprint 07

#### PRD Coverage
`08-uc-shell` (UC-SHELL-02) · `10-technical-requirements/04-api-design`

#### Capability Coverage
- **CAP-BFF-05**: when the device is asleep the app says so instead of looking empty; empty-array-on-failure forbidden

---

### Sprint 09: Hybrid search answers a remembered fragment
<a id="sprint-09-find-a-document-from-a-half-remembered-phrase"></a>

**Sequence:** 9 · **Timeline:** Phase 2 · **Status:** 🔵 Planned · **Fidelity:** provisional
**Proposed by:** `nextjs-planner` · `trpc-planner` · `mcp-planner` · `mastra-planner`
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** An operator typing an eleven-word sentence copied verbatim out of seeded document 7 sees that document as the first result row in the Library.
**Entrypoint:** The operator web app at `/library`, typing into the search input, signed in with the device awake.
**Before:** `LibrarySearchBar`, `LibraryRow` and `SearchMatch` are built but wired to placeholder data; there is no `documents.search` procedure and no tRPC surface, so the device's hybrid FTS+vector search has nothing driving it from a browser — the exact gap the PRD names as pain #2.
**Demonstrates:** UC-LIB-01

**Sizing (provisional):** ~4 items · ~8–13 pts — one procedure plus a cross-repo device schema dependency the risk register rates high/medium.

> **FR-BFF-11 is a real blocker, verified**: `SearchResultItemSchema` is `{ _id, title, score, content }` only, and `listDocumentsInputSchema` accepts no filters. Share badges and type chips are unimplementable until the device schema is extended. A Worker-side filtering workaround is explicitly forbidden — it breaks cursor pagination and reads the whole table over the tunnel.

#### Dependencies
- Blocks: Sprint 10 · Dependent on: Sprint 07

#### PRD Coverage
`05-uc-lib` (UC-LIB-01) · `10-technical-requirements/04-api-design` · `03-data-schema`

#### Capability Coverage
- **CAP-BFF-04**: search a remembered fragment and see type and share state on the row

---

### Sprint 10: Filter chips cut the archive down to the row he wants
<a id="sprint-10-narrow-the-archive-with-filter-chips"></a>

**Sequence:** 10 · **Timeline:** Phase 2 · **Status:** 🔵 Planned · **Fidelity:** provisional
**Proposed by:** `nextjs-planner` · `trpc-planner` · `frontend-designer`
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** An operator applying the deep-research category chip narrows the Library from 17 rows to exactly the set Postgres reports for that category, a non-zero count.
**Entrypoint:** The operator web app at `/library`, clicking a filter chip, signed in with the device awake.
**Before:** `FilterChipBar` and `ShareStatePip` are built but drive nothing — there is no filter parameter on any procedure because no procedure exists, and `/library`'s rows come from placeholder props, so a chip today changes what is displayed without changing what was queried.
**Demonstrates:** UC-LIB-02

**Sizing (provisional):** ~4 items · ~5–8 pts — predicates on procedures that exist by this point plus URL state on a built component.

#### Dependencies
- Blocks: — · Dependent on: Sprint 09

#### PRD Coverage
`05-uc-lib` (UC-LIB-02) · `10-technical-requirements/10-routing`

#### Capability Coverage
- **CAP-BFF-04**: filters combine with the query, server-side

---

### Sprint 11: The operator's reading column is the stranger's page
<a id="sprint-11-read-a-document-in-the-calm-column"></a>

**Sequence:** 11 · **Timeline:** Phase 2 · **Status:** 🔵 Planned · **Fidelity:** provisional
**Proposed by:** `nextjs-planner` · `trpc-planner` · `frontend-designer` · `shadcn-ai-elements-planner`
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** The operator opens seeded document 1 at `/library/[documentId]` and counts the same five figures he sees at that document's public `/d/<token>` URL, at the same column width.
**Entrypoint:** The operator web app at `/library/[documentId]` at 1440px, signed in, alongside a second tab on the real public URL.
**Before:** `DocumentScreen` and `DocumentBody` are built and `DocumentBody` is deliberately one shared module, but `/library/[documentId]` renders from placeholder props with no `documents.byId` procedure behind it and no authed `assetBase` — so the operator has never once seen his own document render from real data, which is precisely why the text-only defect went unnoticed for a year.
**Demonstrates:** UC-LIB-03

**Sizing (provisional):** ~4 items · ~8–13 pts — one procedure plus the parity spec that guards the operator/stranger divergence the whole PRD exists to close.

> `T-LIB-019` (the operator's own side-by-side check) is a RELEASE gate. This sprint's gate uses the automated cross-surface parity assertion instead, so it can actually go green.

#### Dependencies
- Blocks: Sprints 12, 20 · Dependent on: Sprints 01, 07

#### PRD Coverage
`05-uc-lib` (UC-LIB-03) · `10-technical-requirements/07-ui-infrastructure` · `11-e2e-testing-criteria`

#### Capability Coverage
- **CAP-EDGE-01**: one renderer module, two mounts, differing only by `assetBase`

---

### Sprint 12: One document, one link, verified before it is sent
<a id="sprint-12-publish-a-document-and-hand-over-one-link"></a>

**Sequence:** 12 · **Timeline:** Phase 3 · **Status:** 🔵 Planned · **Fidelity:** provisional
**Proposed by:** `nextjs-planner` · `trpc-planner` · `mcp-planner` · `shadcn-ai-elements-planner`
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** An operator toggling share on a previously-unshared document sees its `https://docs.holocrnlib.com/d/<token>` URL appear in the same view, with no navigation.
**Entrypoint:** The operator web app — the `ShareControl` on `/library/[documentId]` or the row control on `/library`, signed in with the device awake.
**Before:** `ShareControl` is built with switch, copy field and open-real-URL affordances, but there are no `documents.share` or `documents.unshare` procedures and no tRPC surface, so the control mutates nothing — every share today is minted through the MCP `share_document` tool in an agent session with no operator surface at all.
**Demonstrates:** UC-SHARE-01

**Sizing (provisional):** ~4 items · ~8–13 pts — two mutations plus clipboard and new-tab behaviour on already-built controls.

> Binding: the BFF passes `shareUrl` through **verbatim** and never constructs it — the URL shape is frozen because the MCP tool describes exactly that shape to every agent session. Build **no** preview component; preview is a plain anchor to the real public URL.

#### Dependencies
- Blocks: Sprints 13, 14 · Dependent on: Sprint 11

#### PRD Coverage
`07-uc-share` (UC-SHARE-01) · `10-technical-requirements/04-api-design`

#### Capability Coverage
- **CAP-BFF-04**: share it and get back a link whose shape has not changed

---

### Sprint 13: What is public under his name is answerable by scanning
<a id="sprint-13-scan-what-is-public-across-the-library"></a>

**Sequence:** 13 · **Timeline:** Phase 3 · **Status:** 🔵 Planned · **Fidelity:** provisional
**Proposed by:** `nextjs-planner` · `trpc-planner` · `frontend-designer`
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** An operator scanning `/library` sees the set of rows marked public equal exactly the document ids Postgres reports as `is_public`.
**Entrypoint:** The operator web app at `/library` with the shared filter chip available, signed in with the device awake.
**Before:** `ShareStatePip` is built and `LibraryRow` reserves a slot for it, but the row data comes from placeholder props with no `isPublic` field behind it, so the pip renders a fabricated state that has never been compared against the database.
**Demonstrates:** UC-SHARE-02

**Sizing (provisional):** ~4 items · ~5–8 pts — field plumbing and one invalidation path on surfaces built in earlier sprints.

> `frontend-designer`: share **state** stays on the row, share **actions** live in the overflow menu — never move the pip behind a menu. The settle pulse fires on the mutation settling, never on the optimistic write, because a pulse on the optimistic write claims a revocation that has not propagated.

#### Dependencies
- Blocks: — · Dependent on: Sprint 12

#### PRD Coverage
`07-uc-share` (UC-SHARE-02)

#### Capability Coverage
- **CAP-BFF-04**: share state on every row, and a filter of its own

---

### Sprint 14: Revocation is one click and a stated bound
<a id="sprint-14-take-a-share-back-inside-sixty-seconds"></a>

**Sequence:** 14 · **Timeline:** Phase 3 · **Status:** 🔵 Planned · **Fidelity:** provisional
**Proposed by:** `nextjs-planner` · `trpc-planner` · `mastra-planner` · `cloudflare-workers-planner`
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** An operator unsharing a document from its Library row sees its previously-working public URL serve the withdrawn page within sixty seconds.
**Entrypoint:** The operator web app — the unshare action on a `/library` row, then the public reader page at that document's `/d/<token>` URL polled from a second browser on a different network.
**Before:** There is no unshare procedure and no operator surface for revocation at all — an operator today can only unshare through the MCP tool in an agent session, and nothing anywhere states the propagation bound to him.
**Demonstrates:** UC-SHARE-03

**Sizing (provisional):** ~5 items · ~8–13 pts — one mutation plus the copy/header coupling and a real-zone timing lane that cannot run in the blocking suite.

> ⚠️ **This sprint's gate sentence is not yet settled.** `mastra-planner` FINDING-09: `unshare_document` nulls `share_token`, so a re-share mints a **new** token and every circulating link stays permanently dead — contradicting `UC-SHARE-03 AC-5` / `T-SHARE-014` either way. If revocation is permanent the gate reads "a revoked link never resolves again and the operator is told so"; if the token is preserved it reads "a re-shared document resolves again at the same address". Different gate, different `before`, different UI copy. **Settle before committing this sprint.** `mastra-planner` recommends keeping the device behaviour and correcting the criterion, on the grounds that a revocation anyone with the old link can undo is not a revocation.

#### Dependencies
- Blocks: — · Dependent on: Sprints 05, 12

#### PRD Coverage
`07-uc-share` (UC-SHARE-03) · `10-technical-requirements/04-api-design`

#### Capability Coverage
- **CAP-BFF-04**: unshare uses `unshare_document`; `revocationSlaSeconds: 60` returned so the UI states the bound as fact
- **CAP-EDGE-01**: the 60s revocation bound measured against the real zone

---

### Sprint 15: The agent answers and executes with no approval ladder
<a id="sprint-15-ask-the-agent-and-watch-it-execute"></a>

**Sequence:** 15 · **Timeline:** Phase 3 · **Status:** 🔵 Planned · **Fidelity:** provisional
**Proposed by:** `nextjs-planner` · `aisdk-planner` · `trpc-planner` · `mcp-planner` · `cloudflare-workers-planner` · `shadcn-ai-elements-planner`
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** An operator asking a question in Chats sees at least one collapsed tool line naming a real device tool that the device platform's own invocation log confirms was called during that turn.
**Entrypoint:** The operator web app at `/chats`, signed in, with the device awake.
**Before:** `ChatsScreen`, `Composer`, the ai-elements `Tool`/`Message`/`Conversation` copies and `StreamingCursor` are all built, but every callback is a placeholder prop: there is no `chat.stream` procedure, no AI SDK loop, no MCP client, and no tRPC surface at all. Submitting in the composer today reaches nothing.
**Demonstrates:** UC-CHAT-01

**Sizing (provisional):** ~10 items · ~21–34 pts — the agent loop, the MCP attach, the streaming transport and the fixture seam are all new and stacked on two unverified beta behaviours; expect this to split at commit time.

> **Two order-critical probes belong at the front of this sprint, and either can invalidate the design rather than cost a task:**
> 1. **Streaming buffering** — `trpc-planner`'s BFF-000: prove ≥2 chunk arrivals ≥800ms apart on a real workerd server, before the router, the loop or the reducer. `cloudflare-workers-planner` dissented and argued this belongs in sprint 01 dark-justified; `nextjs-planner` placed it here where it has a surface. Unresolved — decide at promotion.
> 2. **MCP gateway Origin** — `mcp-planner` proved by running the real gateway that a no-`Origin` POST returns 200 under `enableDnsRebindingProtection`, because SDK 1.30.0 guards with `if (originHeader && !allowed)`. It holds **accidentally**; the SDK is pinned exact at `1.30.0`, so the risk is a deliberate bump. Pin it with a test whose failure message names the SDK version. Sprint 01's step 30 is already a free early-warning canary for this.
>
> Also binding: `useChat`/`useCompletion` are unavailable through tRPC (trpc#6103) — AI Elements are prop-driven here by design. `T-CHAT-023` is a build gate: no approval, plan or confirmation type may be constructible in the shipped surface, even unreachably.

#### Dependencies
- Blocks: Sprints 16, 17, 18, 19, 20 · Dependent on: Sprint 07

#### PRD Coverage
`04-uc-chat` (UC-CHAT-01) · `10-technical-requirements/04-api-design` · `08-technical-risks`

#### Capability Coverage
- **CAP-AGENT-01**: a plain question gets a streamed answer that used the device's real tools
- **CAP-BFF-01**: tool lines appear as work happens, no approval gate
- **CAP-EDGE-02**: a multi-tool turn completes without exhausting the Worker CPU budget

---

### Sprint 16: The carried-over command surface is one keystroke away
<a id="sprint-16-slash-commands-from-any-screen"></a>

**Sequence:** 16 · **Timeline:** Phase 3 · **Status:** 🔵 Planned · **Fidelity:** provisional
**Proposed by:** `nextjs-planner` · `aisdk-planner` · `shadcn-ai-elements-planner`
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** Pressing Cmd-K from `/library` and typing `/search batch latency` dispatches a turn the device platform records with the argument intact.
**Entrypoint:** The operator web app at `/library`, using the global command palette, signed in with the device awake.
**Before:** `CommandPalette` and `SlashCommandPopover` are built and share one `SLASH_COMMANDS` data source, and `AppShell` mounts the palette, but activating a command reaches no dispatch path — there is no `chat.stream` and no command routing from the Library into Chats.
**Demonstrates:** UC-CHAT-02

**Sizing (provisional):** ~4 items · ~5–8 pts — parsing and routing on two already-built mounts of one command list.

> Command routing is a **deterministic parser ahead of the model turn**, never left to the model to decide by prompt. `frontend-designer` G6: whether `/help` opens the palette or emits a transcript message is an unmade product decision — settle it before this sprint plans around it.

#### Dependencies
- Blocks: Sprint 18 · Dependent on: Sprint 15

#### PRD Coverage
`04-uc-chat` (UC-CHAT-02) · `10-technical-requirements/07-ui-infrastructure`

#### Capability Coverage
- **CAP-AGENT-02**: the slash-command interpreter is deterministic, not model-routed

---

### Sprint 17: The transcript is a trustworthy record
<a id="sprint-17-one-card-per-record"></a>

**Sequence:** 17 · **Timeline:** Phase 4 · **Status:** 🔵 Planned · **Fidelity:** provisional
**Proposed by:** `nextjs-planner` · `trpc-planner` · `aisdk-planner` · `shadcn-ai-elements-planner`
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** A scripted twenty-turn conversation that produces six records renders exactly six document cards, one per record id, across two full scrollback traversals.
**Entrypoint:** The operator web app at `/chats/[conversationId]`, signed in, against the real device platform.
**Before:** `ResearchCard` and `LibraryRow` are built to render from a record id, but nothing feeds them: there is no `record-ref` stream part, no invalidation coalescer, no `documents.byId` query behind the card, and no turn persistence — so the duplicate-card defect the PRD names as pain #3 has no structural fix in place yet.
**Demonstrates:** UC-CHAT-03

**Sizing (provisional):** ~6 items · ~13–21 pts — this is the architectural rule that makes the defect impossible rather than patched, so it is enforcement work as much as feature work.

> **CAP-BFF-02 is currently violated by the built prop shape**: `ChatsScreen`'s `researchRun` prop carries title, progress, findingsCount and elapsedLabel, but the contract says card components take an **id prop only**. `shadcn-ai-elements-planner`'s fix is a thin `ResearchCardById` wrapper owning the `byId` query — one small new file, zero change to the verified organism, and its five Storybook stories keep working. Proof is a frame capture finding zero record body text on the stream, plus a blocked-query run rendering no card contents.

#### Dependencies
- Blocks: Sprints 18, 19 · Dependent on: Sprint 15

#### PRD Coverage
`04-uc-chat` (UC-CHAT-03) · `10-technical-requirements/09-capability-chains`

#### Capability Coverage
- **CAP-BFF-02**: a card appears exactly once and always shows current state; the stream carries invalidations, the query carries truth

---

### Sprint 18: A twenty-minute run is a device job, not a held request
<a id="sprint-18-dispatch-a-long-research-run"></a>

**Sequence:** 18 · **Timeline:** Phase 4 · **Status:** 🔵 Planned · **Fidelity:** provisional
**Proposed by:** `nextjs-planner` · `aisdk-planner` · `trpc-planner` · `mastra-planner`
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** Submitting `/deep-research <topic>` produces a research card carrying the same session id the device's Postgres row reports, within two seconds.
**Entrypoint:** The operator web app at `/chats`, submitting the slash command, signed in with the device awake and the real research pipeline running.
**Before:** `ResearchCard` is built with dispatched, stalled, cancelled and finished states, but no `research.byId` or `research.cancel` procedure exists and no hand-off path exists, so nothing can create a card and nothing can drive its progress from real run state.
**Demonstrates:** UC-CHAT-04

**Sizing (provisional):** ~6 items · ~13–21 pts — a dispatch contract, a polling lifecycle and a cancel path, each proven against a real long-running device job.

> `mastra-planner` FINDING-10: the device contracts **already exist** and are correct — `deep_research_result` already defaults `waitMs` to 0 and returns real `progress.round` / `subQuestionsClosed` / `nextPollAfterMs`; `deep_research_control` is already idempotent on `controlRequestKey`. The risk is entirely client-side: a timer-driven animation would pass a naive test and fail the criterion that progress must strictly increase across two real polls. Cancelling the chat turn does **not** cancel the device job — `research.cancel` must exist as a distinct surface or the operator visually cancels a run that keeps spending. `T-CHAT-024` (real machine sleep) is a RELEASE gate.

#### Dependencies
- Blocks: — · Dependent on: Sprints 15, 16, 17

#### PRD Coverage
`04-uc-chat` (UC-CHAT-04) · `10-technical-requirements/04-api-design`

#### Capability Coverage
- **CAP-BFF-03**: a 20-minute run survives navigation, shows honest progress, and can actually be stopped
- **CAP-AGENT-02**: the turn terminates immediately after the hand-off; no Worker request holds a 20-minute job

---

### Sprint 19: A lost connection does not lose the record of the turn
<a id="sprint-19-an-interrupted-turn-says-so"></a>

**Sequence:** 19 · **Timeline:** Phase 4 · **Status:** 🔵 Planned · **Fidelity:** provisional
**Proposed by:** `nextjs-planner` · `trpc-planner` · `mcp-planner` · `shadcn-ai-elements-planner`
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** Hard-reloading the browser mid-stream leaves that turn present in the reopened transcript carrying an explicit interrupted marker persisted server-side.
**Entrypoint:** The operator web app at `/chats/[conversationId]`, reloading roughly 200 words into a real streaming turn, signed in.
**Before:** `Message` is built with an outcome discriminated union including an interrupted branch, but with no turn-boundary persistence a reload discards the entire conversation rather than just the in-flight turn — nothing server-side records that a turn was interrupted, so the marker has no data to render from.
**Demonstrates:** UC-CHAT-05

**Sizing (provisional):** ~4 items · ~8–13 pts — persistence plus rendering on a built component.

> **Cross-repo blocker, verified** (`mastra-planner` FINDING-05 / `trpc-planner` FR-BFF-12): the origin has **no** conversations read endpoints. `PATCH` and `DELETE /api/conversations/:id` exist; `GET /api/conversations` and `GET /api/conversations/:id` do not. `conversations.list` and `conversations.byId` are unimplementable until the device grows that surface.

#### Dependencies
- Blocks: — · Dependent on: Sprints 15, 17

#### PRD Coverage
`04-uc-chat` (UC-CHAT-05) · `10-technical-requirements/08-technical-risks`

#### Capability Coverage
- **CAP-BFF-01**: an abrupt stream end is an error state, never a silent completion
- **CAP-BFF-02**: the transcript states which records produced before the interruption survived

---

### Sprint 20: The reading column's one AI affordance
<a id="sprint-20-ask-about-the-passage-in-front-of-you"></a>

**Sequence:** 20 · **Timeline:** Phase 4 · **Status:** 🔵 Planned · **Fidelity:** provisional
**Proposed by:** `nextjs-planner` · `trpc-planner` · `frontend-designer` · `betterauth-planner`
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** Selecting a sentence in `/library/[documentId]` and activating "Ask about this" opens Chats with that sentence quoted verbatim in the composer.
**Entrypoint:** The operator web app at `/library/[documentId]`, dragging a text selection and activating the affordance, signed in with the device awake.
**Before:** `AskAboutThis` is built and owns its selection state internally, but the hand-off has no destination that can receive a quote: `chat.stream` has no quote field, the composer's quote prop is unwired, and no reading-position restore exists for the return trip.
**Demonstrates:** UC-LIB-04

**Sizing (provisional):** ~6 items · ~8–13 pts — one contract field plus navigation and scroll-restore wiring on components already built.

> **Broken end to end in two places** (`frontend-designer` G2): `DocumentScreen` pushes `/chats?quote=<passage>` carrying **no document identity**, while `ComposerProps.quotedPassage` requires `{ documentTitle, passage }` — so the chip can never name its source. And `ChatsPage` never reads a `quote` search param at all, so the passage is discarded on arrival. The transcript-side quote (how it renders on the sent message afterwards) is still undrawn, and `UC-LIB-04 AC-3` requires it.

#### Dependencies
- Blocks: — · Dependent on: Sprints 11, 15

#### PRD Coverage
`05-uc-lib` (UC-LIB-04) · `10-technical-requirements/09-capability-chains`

#### Capability Coverage
- **CAP-BFF-06**: select a passage, ask about it, and the answer addresses that passage in that document

---

## Capability chain coverage (roadmap-wide)

Every `CAP-*` in the PRD is claimed by at least one sprint.

| Chain | Sprint(s) |
|---|---|
| CAP-EDGE-01 | 01, 02, 03, 04, 05, 06, 11, 14 |
| CAP-EDGE-02 | 15 |
| CAP-AUTH-01 | 07 |
| CAP-AUTH-02 | 01, 02 |
| CAP-AUTH-03 | 07 |
| CAP-AUTH-04 | 07 |
| CAP-AUTH-05 | 01 |
| CAP-BFF-01 | 15, 19 |
| CAP-BFF-02 | 17, 19 |
| CAP-BFF-03 | 18 |
| CAP-BFF-04 | 06, 09, 10, 12, 13, 14 |
| CAP-BFF-05 | 08 |
| CAP-BFF-06 | 20 |
| CAP-AGENT-01 | 15 |
| CAP-AGENT-02 | 16, 18 |

## Use-case coverage (roadmap-wide)

All 20 in-scope use cases are demonstrated end-to-end by exactly one sprint's gate. No UC is undemonstrated; no UC is touched-everywhere-proven-nowhere.

`UC-READ-01` 01 · `UC-READ-02` 02 · `UC-READ-03` 04 · `UC-READ-04` 03 · `UC-READ-05` 05 · `UC-READ-06` 06 · `UC-SHELL-01` 07 · `UC-SHELL-02` 08 · `UC-LIB-01` 09 · `UC-LIB-02` 10 · `UC-LIB-03` 11 · `UC-LIB-04` 20 · `UC-SHARE-01` 12 · `UC-SHARE-02` 13 · `UC-SHARE-03` 14 · `UC-CHAT-01` 15 · `UC-CHAT-02` 16 · `UC-CHAT-03` 17 · `UC-CHAT-04` 18 · `UC-CHAT-05` 19

---

*Generated by `/kb-sprint-plan` from nine staged specialist proposals plus four fusion rounds at `.tmp/kb-sprint-plan/web-client/`. Every lens DELIVERED. Sprint 01's gate, tasks and steps were authored by the dispatched specialist set and fused by `nextjs-planner`; the orchestrator merged, sequenced, validated and rendered, and authored no gate sentence, test step or task.*
