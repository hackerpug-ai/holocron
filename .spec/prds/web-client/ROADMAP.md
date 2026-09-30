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

**Sprints:** 20  (14 committed · 6 provisional)
**Total Tasks:** 145  (committed sprints only; provisional sprints carry a size band)
**Provisional band:** ~68–110 pts across sprints 15–20
**Current Sprint:** Sprint 14 (in flight). Sprints 01–12 are accepted — each human-testing gate was verified. Status lines for sprints 01–10 were closed on 2026-09-22; sprint 11 was closed on 2026-09-23 (gate verified 61/61 on 2026-09-22); sprint 12 was closed on 2026-09-24 (gate verified 33/33). Sprint 13 was accepted on 2026-09-27. · Sprint 03 promoted to committed and expanded 2026-09-06 · Sprint 04 promoted to committed and expanded 2026-09-08 · Sprint 05 promoted to committed and expanded 2026-09-10 · Sprint 06 promoted to committed 2026-09-12 (11 tasks / 49 pts vs a ~4-item / 8–13-pt sketch) · Sprint 07 promoted to committed 2026-09-14 (13 tasks / 51 pts vs a ~9-item / 21–34-pt sketch; gate count corrected 17→19) · Sprint 08 promoted 2026-09-15 · Sprint 09 promoted to committed 2026-09-16 (5 tasks / 34 pts vs a ~4-item / 8–13-pt sketch; filters-in-scope settled by 3 fusion rounds) · Sprint 10 promoted to committed 2026-09-16 (8 tasks / 37 pts vs a ~4-item / 5–8-pt sketch; facet world + search-leg rulings settled by 2 fusion rounds) · Sprint 11 promoted to committed 2026-09-18 (14 tasks / 55 pts vs a ~4-item / 8–13-pt sketch; production deploy + first contact added by operator decision) · Sprint 12 promoted to committed 2026-09-20 (12 tasks / 41 pts vs a ~4-item / 8–13-pt sketch; seed subject overruled by the seed owner on a figure-chain defect, PRD mount instruction found unbuildable) · Sprint 14 promoted to committed 2026-09-30 (12 tasks / 40 pts vs a ~5-item / 8–13-pt sketch; revocation ruled permanent and the gate sentence reworded to require the stated bound, both by operator decision)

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
   *Sharpened during sprint-03 promotion (2026-09-06), by grep rather than by reading:* the FIXTURE half is already discharged — `seed-e2e.ts:126` retokened seeded document 10 to `mcp-00000000-0000-4000-8000-b0000000000a` under sprint 01's PLAT-001, and `share-e2e-legacy` is **seeded nowhere**. What remains is spec text, in exactly two places that matter:
   `11-e2e-testing-criteria.md:198` (T-READ-023's fixture column), and — **the one that will bite** — the locked scenario `.spec/scenarios/UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite.scenario.md`, which hard-codes `share-e2e-legacy` in its `start_state` AND asserts it "resolving to document id `doc-0417`" in `must_observe`, for a token no seed creates.
   **That makes Sprint 06's flow unprovable as written** — the same defect class as sprint 03's gate naming a heading that occurred 0 times in its fixture. Fix it before Sprint 06 is promoted, and note it is a `.spec/scenarios/` edit, so it belongs to the scenario authority and must be made deliberately: it changes what that sprint claims to prove. Sprint 01's `WEB-002` task file also contains the string, but as a grammar-acceptance case, which is correct usage — leave it alone.
3. **`packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json`** is labelled `"kind": "immutable-pre-freeze-article-baseline"` and warns against rewriting `expected`, but `sprint29-soak-flip.test.ts` asserts only `provenance.kind` — its `sha256`, `byteLength` and `shareToken` are compared to nothing. That mislabelling cost one planning round and two wrong sizings. One clarifying comment fixes it; it belongs to whoever next touches the sprint29 suite.

## Known defect in this roadmap — resolved 2026-09-12

Sprint 01 was planned with gate steps that ran a test suite instead of the product: the mk6 integration-test step (9) and the `document-body-golden` step (26). Steps 32 and 33 had the same defect, and the 2026-09-03 gate run left all three unexecuted as D7 wiring gaps. **Resolved:** step 9 now runs `bin/holo cutover:verify-article` against the running origin; step 26 `curl`s the served page and diffs every figure's markup and image pixel sizes against the committed golden file; step 32 cold-boots the stack with `node scripts/e2e-web.mjs --hold` and checks the booted page with `curl`; step 33 is split into steps 33–35 (static-target refusal, origin-down remedy, and the GitHub Actions run for `main`). Every new command was run against real services, including negative controls, and its output and D7 result are recorded in `tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/GATE-AMENDMENT-WEB01.md`.

One item stays open: step 35 can pass only after the operator pushes `main` to GitHub.

## Sprint Sequence

| # | Milestone | Sprint | Gate | Tasks | Dependencies | Status | Branch | PR |
|---|-----------|--------|------|-------|--------------|--------|--------|----|
| 1 | — | [Sprint 01: A shared document renders every figure it carries](#sprint-01-public-reader-renders-its-figures) | Five figures render in full, none cropped, to a logged-out stranger | 17 | — | ✅ Accepted | main | — (landed on main) |
| 2 | — | [Sprint 02: The public page follows the reader's own colour scheme](#sprint-02-cold-reader-lands-on-a-light-page) | Phone in light mode gets a light page | 13 | Sprint 01 | ✅ Accepted | main | — (landed on main) |
| 3 | — | [Sprint 03: A section of a long document is addressable by link](#sprint-03-deep-link-into-a-long-document) | Copied heading anchor lands a second reader on that section | 10 | Sprints 01, 02 | ✅ Accepted | main | — (landed on main) |
| 4 | — | [Sprint 04: A share link previews as a research write-up before it is opened](#sprint-04-a-pasted-link-unfurls-with-a-hero-image) | og:image resolves to a 200 image | 7 | Sprint 01 | ✅ Accepted | main | — (landed on main) |
| 5 | — | [Sprint 05: A withdrawn document is explained calmly and cached at the edge](#sprint-05-a-revoked-link-stops-reaching-the-device) | 20 visits to a dead link produce one origin hit | 5 | Sprint 01 | ✅ Accepted | main | — (landed on main) |
| 6 | — | [Sprint 06: Every share link already in circulation keeps working, now with figures](#sprint-06-cut-the-public-hostname-over) | A pre-rewrite token resolves on the new reader with figures | 11 | Sprints 01, 05 | ✅ Accepted | main | — (landed on main) |
| 7 | — | [Sprint 07: The operator signs in once and reaches his own library](#sprint-07-sign-in-and-see-the-real-archive) | Sign in, land on /library listing 19 seeded documents | 13 | Sprint 01 | ✅ Accepted | main | — (landed on main) |
| 8 | — | [Sprint 08: An unreachable device is named, not rendered as an empty archive](#sprint-08-the-device-is-asleep-and-the-app-says-so) | Stopped device names itself instead of an empty archive | 6 | Sprint 07 | ✅ Accepted | main | — (landed on main) |
| 9 | — | [Sprint 09: Hybrid search answers a remembered fragment](#sprint-09-find-a-document-from-a-half-remembered-phrase) | An 11-word verbatim phrase returns its document first | 5 | Sprint 07 | ✅ Accepted | main | — (landed on main) |
| 10 | — | [Sprint 10: Filter chips cut the archive down to the row he wants](#sprint-10-narrow-the-archive-with-filter-chips) | A category chip narrows to exactly the Postgres set | 8 | Sprint 09 | ✅ Accepted | main | — (landed on main) |
| 11 | — | [Sprint 11: The operator's reading column is the stranger's page](#sprint-11-read-a-document-in-the-calm-column) | Same figure count and column width on both surfaces | 14 | Sprints 01, 07 | ✅ Accepted | main | — (landed on main) |
| 12 | — | [Sprint 12: One document, one link, verified before it is sent](#sprint-12-publish-a-document-and-hand-over-one-link) | Share toggle surfaces the real public URL in the same view | 12 | Sprint 11 | ✅ Accepted | main | — (landed on main) |
| 13 | — | [Sprint 13: What is public under his name is answerable by scanning](#sprint-13-scan-what-is-public-across-the-library) | Rows marked public equal the is_public set exactly | 12 | Sprint 12 | ✅ Accepted | main | — (landed on main) |
| 14 | — | [Sprint 14: Revocation is one click and a stated bound](#sprint-14-take-a-share-back-inside-sixty-seconds) | Unshare states its 60s bound; the old link dies inside it | 12 | Sprints 05, 12 | 🟠 In flight | — | — |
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
> Status-Note: Accepted by the operator. Machine gate verdict was blocked solely on the three D7 wiring-gap steps (9/32/33 — wholesale test suites); all 30 executed product steps passed, 0 failures. See `tasks/sprint-01-…/GATE-RESULTS.md`. Steps 9/26/32/33 rewritten 2026-09-12 as product observables (33 split into 33–35); see `tasks/sprint-01-…/GATE-AMENDMENT-WEB01.md`.
**Proposed by:** fused from all nine lenses — `nextjs-planner` (assembly + token ruling) · `mastra-planner` (device slice + retoken ruling) · `cloudflare-workers-planner` (edge slice + boundary-module ruling) · `frontend-designer` (figure + grid) · `trpc-planner` · `mcp-planner` · `betterauth-planner` · `shadcn-ai-elements-planner` · `aisdk-planner`
**Milestone:** —
**Branch:** —
**PR:** —

#### Human Testing Gate

**Gate:** A stranger with no login opens `https://<built-worker>/d/share-e2e-figures` and sees all five of that document's figures rendered in full, none of them cropped.
**Entrypoint:** The public reader page `/d/<token>` served by the built `packages/web` Cloudflare Worker (vinext build + `wrangler dev --local`, booted by `pnpm e2e:web`), opened in a fresh private browser window with no login — the same route and URL shape `docs.holocrnlib.com/d/<token>` serves in production. A raw `curl` of that same URL is the headless observation of the same surface.
**Before:** The only way to reach that route today is `pnpm web:dev`; `packages/web` has no `wrangler.jsonc` and nothing that produces a worker artifact, so no real response header can be observed anywhere. The route renders `app/(public)/d/[token]/page.tsx`, whose `getPublicDocument()` returns a hardcoded stub, so the page paints "Untitled" and "This document has no content yet." with ZERO figures. There is no `/d/<token>/assets/<id>` route. The origin's `GET /article/:shareToken` calls `articleHtml()` unconditionally (`hono-app.ts:160`), so a Server Component rendering markdown has nothing to start from. `seed:e2e` creates 17 public documents and zero `document_assets`, and no token named `share-e2e-figures` exists at all. Separately `Figure.tsx`'s img carries `object-cover`, which crops rather than contains, and it emits `[grid-column:full]` against a `grid-template-columns` that defines no such line name — so even once bytes arrive, a wide chart would render cropped and would not break the measure. There is no `@playwright/test`, cypress or puppeteer in any workspace `package.json`; `.e2e/` holds only `maestro/`.
**Demonstrates:** UC-READ-01

**Test Steps:** *(35 — count governed by coverage; each runnable by a stranger verbatim)*

1. From the repo root run `pnpm install`, then `cd packages/web && pnpm exec playwright install chromium webkit` — both exit 0, and `pnpm exec playwright --version` prints a version string.   `exercises: WEB-008`
2. With Postgres running and `DATABASE_URL` pointing at a non-production database, run `pnpm seed:e2e --json` from the repo root — the JSON report contains `"documents": 17` and `"document_assets": 3`.   `exercises: PLAT-001, PLAT-002`
3. Run `psql "$DATABASE_URL" -c "SELECT share_token FROM documents WHERE share_token LIKE 'share-e2e%' ORDER BY 1"` — prints exactly two rows, `share-e2e-figures` and `share-e2e-plain`.   `exercises: PLAT-001`
4. Run `psql "$DATABASE_URL" -c "SELECT count(*) FROM documents WHERE share_token = 'mcp-00000000-0000-4000-8000-b0000000000a'"` — prints 1, confirming a fixture exists on the production token shape `share_document` actually mints.   `exercises: PLAT-001`
5. Run `psql "$DATABASE_URL" -c "SELECT count(*) FROM documents WHERE share_token = 'e2e-share-token-00000000-0000-4000-8000-000000000001'"` — prints 1, confirming the mk6 cutover gate's frozen comparator token was left untouched.   `exercises: PLAT-001`
6. Run `psql "$DATABASE_URL" -c "SELECT count(*) FROM document_assets a JOIN documents d ON d.id::text = a.document_id WHERE d.share_token = 'share-e2e-figures'"` — prints 3.   `exercises: PLAT-002`
7. Start the origin with `bun packages/platform/src/index.ts`, then run `curl -s -H 'Accept: application/json' http://127.0.0.1:4111/article/share-e2e-figures | jq -r '.content' | grep -o '!\[' | wc -l` — prints 5.   `exercises: PLAT-003, PLAT-002`
8. Run the same URL with no Accept header: `curl -s http://127.0.0.1:4111/article/share-e2e-figures | head -1` — prints `<!DOCTYPE html>`, proving the incumbent HTML branch the old standalone reader and the mk6 cutover baseline depend on is still alive.   `exercises: PLAT-003`
9. With the origin from step 7 still running on :4111, run `HOLO_VERIFY_BASE_URL=http://127.0.0.1:4111 bin/holo cutover:verify-article --baseline packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json --base-url http://127.0.0.1:4111 --json` — it exits 0 and prints `"ok": true`, `"match": true`, `"status": 200` and `"byteLength": 4026`, with `"sha256"` equal to `"baselineSha256"` (`8774761a66d76b01f8f38470a09a5781a1e7a9b88253847e10eef44d1e7912b9`). This proves the incumbent HTML article for the frozen comparator token `e2e-share-token-00000000-0000-4000-8000-000000000001` is still byte-identical to the immutable pre-freeze baseline. `HOLO_VERIFY_BASE_URL` is required: without it the CLI refuses with `MISSING_DEPLOYMENT_ENV`.   `exercises: PLAT-001, PLAT-003`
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
26. Against the Worker from step 11, compare every figure on `/d/share-e2e-figures` with the committed golden file `packages/web/e2e/golden/document-body/share-e2e-figures.html`, from the repo root with `DATABASE_URL` still pointing at the database seeded in step 2. (a) Run `curl -s -o .tmp/share-e2e-figures.html -w '%{http_code}\n' http://127.0.0.1:8788/d/share-e2e-figures` — prints 200. (b) Run `perl -0ne 'print "$1\n" while /(<figure\b.*?<\/figure>)/gs' .tmp/share-e2e-figures.html | perl -pe 's/ ([A-Za-z][A-Za-z-]*)="/ \L$1\E="/g; s#"/>#">#g; s#http://127\.0\.0\.1:4111#{{originBase}}#g' | sed -f <(psql "$DATABASE_URL" -Atc "SELECT 's#' || f.id || '#{{asset' || (row_number() OVER (ORDER BY f.original_name) - 1) || '}}#g' FROM document_assets a JOIN documents d ON d.id::text = a.document_id JOIN file_objects f ON f.id::text = a.file_object_id WHERE d.share_token = 'share-e2e-figures'") | diff - <(grep '^<figure' packages/web/e2e/golden/document-body/share-e2e-figures.html) && echo "figures identical to golden: $(grep -c '^<figure' packages/web/e2e/golden/document-body/share-e2e-figures.html)"` — prints only `figures identical to golden: 5`. This compares each served figure's caption text, sanitised `src` and `alt`, and full markup with the golden. The seeded asset ids and origin base become the golden's `{{assetN}}` and `{{originBase}}` placeholders, and attribute names are lowercased and `<img …/>` loses its slash, which is how a browser serialises the same HTML. Any difference prints a `diff` and exits 1. (c) Run `diff <(perl -0ne 'print "$1\n" while /<button[^>]*><img [^>]*src="([^"]+)"/g' .tmp/share-e2e-figures.html | while read -r src; do case "$src" in http*) url="$src" ;; *) url="http://127.0.0.1:8788$src" ;; esac; curl -s -o .tmp/figure.bin "$url"; file -b .tmp/figure.bin | grep -oE '[0-9]+ x [0-9]+' | tr -d ' '; done) <(grep -oE 'golden-intrinsic: [0-9]+x[0-9]+' packages/web/e2e/golden/document-body/share-e2e-figures.html | cut -d' ' -f2) && echo "intrinsic dimensions identical to golden: $(grep -oE 'golden-intrinsic: [0-9]+x[0-9]+' packages/web/e2e/golden/document-body/share-e2e-figures.html | cut -d' ' -f2 | paste -sd' ' -)"` — prints only `intrinsic dimensions identical to golden: 2400x1600 1200x800 1200x800 1200x800 1200x800`, the pixel sizes `file` reads from the image bytes each figure actually serves. (d) Run `perl -0ne 'print "$1\n" while /(<img\b[^>]*>)/g' .tmp/share-e2e-figures.html | awk '/ (width|height|title)=/{n++} END{print "img tags: " NR ", with width/height/title: " n+0}'` — prints `img tags: 10, with width/height/title: 0`.   `exercises: WEB-005`
27. Run `grep -rc 'CF_ACCESS_CLIENT' packages/web/.next/static packages/web/.vinext 2>/dev/null | grep -v ':0' | wc -l` — prints 0, proving the Access service token reached no client-shipped bundle.   `exercises: WEB-003`
28. Request a token that was never minted: `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8788/d/share-e2e-neverminted` — prints 404.   `exercises: WEB-002, WEB-004`
29. Request a path-traversal token: `curl -s -o /dev/null -w '%{http_code}\n' 'http://127.0.0.1:8788/d/..%2F..%2Fapi%2Fdocuments'` — prints 404.   `exercises: WEB-002, SEC-001`
30. Watch the origin terminal from step 7 while repeating the traversal request from step 29 — no new `GET /article/` line is printed, proving the origin fetch was never constructed.   `exercises: SEC-001, WEB-003`
31. Take one asset id observed in the Network panel and request it under the other seeded token: `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8788/d/share-e2e-plain/assets/<that-id>` — prints 404.   `exercises: SEC-001, WEB-006, PLAT-001`
32. Cold-boot the whole stack with one command and no servers started by hand. (a) From the repo root run `pnpm install --frozen-lockfile` — exits 0. (b) In a separate terminal run `DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod E2E_BASE_URL=http://127.0.0.1:18788 E2E_ORIGIN_URL=http://127.0.0.1:14111 node scripts/e2e-web.mjs --hold` — it seeds the database, builds the Worker, starts its own origin and Worker, and within about five minutes prints `e2e-web: services ready — origin http://127.0.0.1:14111 …, worker http://127.0.0.1:18788 …` followed by `e2e-web: holding — close stdin for a clean stop (exit 0)`. Hold mode runs no Playwright spec. The private ports keep the page you observe separate from the hand-started servers of steps 7 and 11. (c) In the step shell run `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:18788/d/share-e2e-figures` — prints 200. (d) Run `curl -s http://127.0.0.1:18788/d/share-e2e-figures | grep -o '<figure' | wc -l` — prints 5. (e) Press Ctrl-D in the harness terminal — it prints `e2e-web: exit 0 — hold released (stdin closed)` and exits 0; then `lsof -nP -iTCP:18788 -sTCP:LISTEN | wc -l` prints 0.   `exercises: WEB-009, WEB-010, SEC-001, UI-003, WEB-008`
33. Point the harness at a plain static server instead of the built worker. In a separate terminal run `python3 -m http.server 19999 --bind 127.0.0.1`, and confirm `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:19999/` prints 200. Then run `E2E_BASE_URL=http://127.0.0.1:19999 /usr/bin/time -p node scripts/e2e-web.mjs; echo "exit=$?"` — it prints `e2e-web: FAILED — the requested base URL is already served by something that is not a Next-on-Workers build` and `specs run: 0 (playwright not invoked)`, then a `real` time under 10 seconds and `exit=2`. Stop the static server with Ctrl-C.   `exercises: WEB-009`
34. Stage a stopped origin. Confirm `lsof -nP -iTCP:14111 -sTCP:LISTEN | wc -l` prints 0, then run `env -u DATABASE_URL E2E_ORIGIN_MODE=external E2E_ORIGIN_URL=http://127.0.0.1:14111 E2E_BASE_URL=http://127.0.0.1:18788 node scripts/e2e-web.mjs > .tmp/origin-down.log 2>&1; echo "exit=$?"; cat .tmp/origin-down.log; awk '/^[[:space:]]+at /{n++} END{print "stack-frame lines: " n+0}' .tmp/origin-down.log` — it prints `exit=3`, then `e2e-web: FAILED — the Hono origin is not ready` with the lines `service: Hono origin`, `url: http://127.0.0.1:14111` and `start command: bun packages/platform/src/index.ts`, then `specs run: 0 (playwright not invoked)`, and finally `stack-frame lines: 0` — a named preflight remedy, not a stack trace.   `exercises: WEB-009`
35. After the operator has pushed `main` to GitHub, run `gh run list --workflow e2e-web.yml --commit "$(git rev-parse main)" --limit 1 --json conclusion,headSha,url --jq '.[0] | "\(.conclusion) \(.headSha) \(.url)"'` — it prints `success`, the same sha that `git rev-parse main` prints, and the run URL. Then run `gh run view "$(gh run list --workflow e2e-web.yml --commit "$(git rev-parse main)" --limit 1 --json databaseId --jq '.[0].databaseId')" --json jobs --jq '.jobs[].steps[] | "\(.conclusion) \(.name)"'` — every line begins `success` except `skipped Upload Playwright artifacts on failure`, and the list includes `success Install Chromium and WebKit` and `success Run the cold-boot e2e suite`, proving the job installed browsers from cold and passed. If `gh run list` prints nothing because the push did not touch the workflow's paths, dispatch it first with `gh workflow run e2e-web.yml --ref main`. Before any push, the first command fails with `HTTP 404: workflow e2e-web.yml not found on the default branch`.   `exercises: WEB-009`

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

**Sequence:** 2 · **Timeline:** Phase 1 · **Status:** ✅ Accepted (2026-09-06 — gate verified 36/36) · **Fidelity:** committed
**Proposed by:** `nextjs-planner` · `frontend-designer` · `mastra-planner` · `cloudflare-workers-planner` — promoted from provisional by `/kb-sprint-tasks-plan`, authored against the codebase as it is now.
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** A stranger opening the seeded long document at 390×844 with the operating system set to light mode gets a visibly light page — white background, dark text — with no dark treatment anywhere on it.
**Entrypoint:** The public reader page `/d/share-e2e-long` opened in a phone-sized browser (390×844) with `prefers-color-scheme: light`, no login.
**Before (re-validated at promotion):** `share-e2e-long` does not exist — `share_token LIKE 'share-e2e%'` returns exactly two rows, so the gate URL 404s. `documents.published_at` is null on all 17 seeded rows and is never projected by `selectPublicArticle`, so the reader renders whatever date the seed last ran. `documents.title` is returned by the origin and discarded by the web package, so the title is rendered nowhere on the public page. Measured in real WebKit at 390×844, body prose renders a maximum of 45 characters per line against a 45–75 window — exactly on the floor — and the provenance band's content is 71px inside its 64px ceiling. `--paper-ink-muted` computes to 6.22:1 on white against a 7:1 bar, and it is the token painting the publisher and the date. No `color-scheme` is declared anywhere in `packages/web`. The token-drift test `tokens.css` claims exists does not, and 1 of 97 properties drifts. `.spec/e2e-policy/` did not exist. And `.reading-column`, the element every lens first chose as the light-state oracle, paints nothing.
**Demonstrates:** UC-READ-02

**Test Steps:** *(36 — each runnable by a stranger verbatim; the full list with expected outputs lives in [`SPRINT.md`](./tasks/sprint-02-the-public-page-follows-the-reader-s-own-colour-scheme/SPRINT.md))*

1. With Postgres running and `DATABASE_URL` pointing at a non-production database, run `pnpm seed:e2e --json` from the repo root — the JSON report contains `"documents": 18` and `"document_assets": 3`.   `exercises: PLAT-005`
2. Run `psql "$DATABASE_URL" -c "SELECT share_token FROM documents WHERE share_token LIKE 'share-e2e%' ORDER BY 1"` — prints exactly three rows, in this order: `share-e2e-figures`, `share-e2e-long`, `share-e2e-plain`. This deliberately supersedes Sprint 01 gate step 3, which pinned exactly two.   `exercises: PLAT-005`
3. Run `psql "$DATABASE_URL" -tAc "SELECT (published_at IS NULL) AND (date IS NULL) FROM documents WHERE share_token = 'e2e-share-token-00000000-0000-4000-8000-000000000001'"` — prints `t`, confirming the mk6 cutover gate's frozen comparator row gained no field values.   `exercises: PLAT-005`
4. Run `psql "$DATABASE_URL" -tAc "SELECT title, published_at::date FROM documents WHERE share_token = 'share-e2e-long'"` — prints `Edge Inference Cost Curves|2026-03-12` on one line.   `exercises: PLAT-005`
5. Run `psql "$DATABASE_URL" -tAc "SELECT array_length(regexp_split_to_array(trim(content), '\s+'), 1) >= 4200, (SELECT count(*) FROM regexp_matches(content, '^# ', 'gn')), (SELECT count(*) FROM regexp_matches(content, '^## ', 'gn')) FROM documents WHERE share_token = 'share-e2e-long'"` — prints `t|0|14`: at least 4,200 words, zero markdown h1 headings, and exactly 14 `##` headings.   `exercises: PLAT-005`
6. Run `psql "$DATABASE_URL" -tAc "SELECT content LIKE '%Batch size above 32 stops improving throughput on the smaller node%' FROM documents WHERE share_token = 'share-e2e-long'"` — prints `t`.   `exercises: PLAT-005`
7. Run `psql "$DATABASE_URL" -tAc "SELECT c.source_url, d.content LIKE '%(' || c.source_url || ')%' FROM citations c JOIN documents d ON d.id = c.document_id WHERE d.share_token = 'share-e2e-long'"` — prints exactly one line ending in `|t`, proving a real citation row exists and the seeded body links to that exact source_url.   `exercises: PLAT-005`
8. Start the origin with `HOLO_ORIGIN_REQUEST_LOG=1 bun packages/platform/src/index.ts`, then run `curl -s -H 'Accept: application/json' http://127.0.0.1:4111/article/share-e2e-long | jq -r '[.title, .publishedAt] | @tsv'` — prints `Edge Inference Cost Curves` and `2026-03-12T00:00:00.000Z` separated by a tab. Before this sprint the second value is `null`, because `published_at` is never projected.   `exercises: PLAT-006, PLAT-005`
9. Prove the incumbent HTML branch is byte-frozen: run `curl -s http://127.0.0.1:4111/article/e2e-share-token-00000000-0000-4000-8000-000000000001 | wc -c` — prints 4026, the exact byteLength pinned in `packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json`.   `exercises: PLAT-006`
10. Run `pnpm --filter @holocron/web build:worker`, then `pnpm --filter @holocron/web dev:worker`, and in a second shell run `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8788/d/share-e2e-long` — prints 200. Today prints 404.   `exercises: PLAT-005`
11. Set your operating system to Light Appearance (macOS: System Settings > Appearance > Light). Open Chrome, press Cmd-Option-I, click the device-toolbar icon, set a custom size of 390 x 844, and load `http://127.0.0.1:8788/d/share-e2e-long` in a fresh private window with no login. Without scrolling you can read a white page with dark text carrying the title `Edge Inference Cost Curves`, the publisher line `Shared from Holocron`, and the date `12 March 2026`, followed by at least three lines of the article's own prose. Nothing on the page is dark-panelled, and no sign-in prompt, cookie banner or modal appears.   `exercises: PLAT-005, DESIGN-005, DESIGN-006, READ02-002`
12. In that page's DevTools console run `const b=document.querySelector('[data-provenance-band]'); const r=b.getBoundingClientRect(); [Math.round(r.bottom), +(r.bottom/window.innerHeight*100).toFixed(1)]` — prints two numbers, the first at most 211 and the second at most 25.0 (expected approximately `[96, 11.4]`).   `exercises: DESIGN-006`
13. In the same console run `const b=document.querySelector('[data-provenance-band]'); [b.scrollHeight <= Math.ceil(b.getBoundingClientRect().height)]` — prints `[true]`. Run the same snippet against `http://127.0.0.1:8788/d/share-e2e-figures` today and it prints `[false]`: 71px of content inside a 64px box, the raw ISO date wrapping past the closing rule.   `exercises: DESIGN-006, DESIGN-005`
14. In the same console run `const t=document.querySelector('[data-provenance-band] time'); [document.querySelectorAll('h1').length, t.textContent, t.getAttribute('datetime')]` — prints `[1, "12 March 2026", "2026-03-12T00:00:00.000Z"]`. Exactly one h1, the visible date in absolute human form, the machine value untouched, and neither containing `undefined`, `Invalid Date`, or a `T`-separated timestamp in the visible text. It must not read `11 March 2026`.   `exercises: DESIGN-006, READ02-002`
15. In the same console measure the MAXIMUM characters on a full line of body prose — not the average, which is a different and much lower number. Paste `const p=[...document.querySelectorAll('.typeset p')].find(e=>e.textContent.length>300); const n=p.firstChild, r=document.createRange(); let L=[],s=0,t=null; for(let i=0;i<n.length;i++){r.setStart(n,i);r.setEnd(n,i+1);const y=Math.round(r.getBoundingClientRect().top); if(t===null)t=y; if(y!==t){L.push(i-s);s=i;t=y;}} L=L.slice(0,-1); ['min',Math.min(...L),'MAX',Math.max(...L),'avg',+(L.reduce((a,c)=>a+c,0)/L.length).toFixed(1)]` — the value printed after `MAX` is between 45 and 75 inclusive, and should be at least 48. The average will print around 43-44 and that is expected and correct. Today the same snippet prints a MAX of 45, exactly on the floor.   `exercises: DESIGN-005, DESIGN-007`
16. In the same console run `[document.documentElement.scrollWidth <= document.documentElement.clientWidth, getComputedStyle(document.documentElement).colorScheme]` — prints `[true, "light"]`. Today the second value prints `"normal"`.   `exercises: DESIGN-005, READ02-004`
17. In the same console verify the oracle element paints before measuring anything from it: `const el=document.querySelector('[data-public-surface]'); [el !== null, getComputedStyle(el).backgroundColor]` — prints `[true, "rgb(255, 255, 255)"]`. It must NOT print `rgba(0, 0, 0, 0)`: a transparent value means every luminance and contrast number below would silently be computed against black.   `exercises: READ02-004, DESIGN-008`
18. In the same console measure every painted surface. Paste `const lin=c=>{c/=255;return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4}; const L=s=>{const m=s.match(/[\d.]+/g).map(Number); if(m.length>3&&m[3]===0) throw new Error('transparent, not a surface: '+s); return 0.2126*lin(m[0])+0.7152*lin(m[1])+0.0722*lin(m[2])}; const surf=document.querySelector('[data-public-surface]'); const els=[surf,...surf.querySelectorAll('*')].filter(e=>{const c=getComputedStyle(e).backgroundColor; const r=e.getBoundingClientRect(); return !/rgba\(0, 0, 0, 0\)|transparent/.test(c) && r.width>2 && r.height>2}); [els.length, +Math.min(...els.map(e=>L(getComputedStyle(e).backgroundColor))).toFixed(3)]` — prints a non-zero element count and a minimum background luminance of at least 0.850.   `exercises: DESIGN-008`
19. In the same console scan the whole page for any value from the dark palette. Paste `const F=['rgb(10, 14, 20)','rgb(17, 24, 32)','rgb(21, 28, 38)','rgb(30, 42, 59)','rgb(33, 44, 60)','rgb(20, 28, 38)','rgb(85, 107, 133)','rgb(232, 228, 222)','rgb(237, 234, 228)','rgb(166, 174, 188)','rgb(159, 173, 192)','rgb(127, 220, 211)','rgb(79, 209, 197)','rgb(58, 50, 19)','rgb(248, 113, 113)','rgb(52, 211, 153)','rgb(251, 191, 36)']; const P=['color','backgroundColor','borderTopColor','borderBottomColor','borderLeftColor','borderRightColor','outlineColor','fill']; [...document.querySelectorAll('*')].flatMap(e=>{const s=getComputedStyle(e); return P.filter(p=>F.includes(s[p])).map(p=>e.tagName+'.'+p)})` — prints an empty array `[]`. Any entry names the exact element and property still painting a dark-palette value on a light page.   `exercises: DESIGN-008, DESIGN-005`
20. In the same console check the reading ink, the band ink and the prose-link ink against the surface that actually paints. Paste `const lin=c=>{c/=255;return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4}; const L=s=>{const m=s.match(/[\d.]+/g).map(Number); if(m.length>3&&m[3]===0) throw new Error('transparent, not a surface: '+s); return 0.2126*lin(m[0])+0.7152*lin(m[1])+0.0722*lin(m[2])}; const cr=(a,b)=>+((Math.max(a,b)+0.05)/(Math.min(a,b)+0.05)).toFixed(2); const bg=L(getComputedStyle(document.querySelector('[data-public-surface]')).backgroundColor); const ink=L(getComputedStyle(document.querySelector('.typeset p')).color); const band=L(getComputedStyle(document.querySelector('[data-provenance-band] time')).color); [cr(bg,ink), cr(bg,band), getComputedStyle(document.querySelector('.typeset p a')).color]` — prints a body ratio of at least 7 (expected approximately 17.96), a band ratio of at least 7 (expected approximately 7.47), and the link colour `rgb(11, 95, 90)`. Today the band ratio is 6.22 and the link prints `rgb(0, 0, 238)`.   `exercises: DESIGN-005, DESIGN-006, DESIGN-008`
21. In DevTools open the Rendering panel (Cmd-Shift-P, type `Show Rendering`), set `Emulate CSS media feature prefers-color-scheme` to `dark`, and in the console paste `const root=getComputedStyle(document.documentElement); const d=document.createElement('div'); d.className='dark'; document.body.append(d); const p=getComputedStyle(d); const names=[...new Set([...document.styleSheets].flatMap(s=>{try{return [...s.cssRules]}catch{return[]}}).flatMap(r=>r.style?[...r.style].filter(n=>n.startsWith('--')):[]))]; const norm=v=>v.trim().replace(/\s+/g,' '); const drift=names.filter(n=>norm(root.getPropertyValue(n))!==norm(p.getPropertyValue(n))); [names.length, drift.length, drift]` — prints a token count near 97, a drift count of `0`, and an empty array. Today it prints a drift count of `1` naming `--facet-line`.   `exercises: DESIGN-008, DESIGN-005`
22. Still with prefers-color-scheme emulated as `dark`, hard-reload the page — it is now visibly dark and `getComputedStyle(document.querySelector('[data-public-surface]')).backgroundColor` prints `rgb(10, 14, 20)`. This is the control proving the page FOLLOWS the operating system rather than being hardcoded light.   `exercises: READ02-006`
23. Set the same Rendering emulation to `no-preference` and reload — the page is light again and the same expression prints `rgb(255, 255, 255)`.   `exercises: READ02-006`
24. Set the emulation back to `light`. In the console run `localStorage.setItem('theme','dark')`, then load `http://127.0.0.1:8788/d/share-e2e-long?theme=dark` in the same window — the response is 200 and the page is still visibly light, with `getComputedStyle(document.querySelector('[data-public-surface]')).backgroundColor` still printing `rgb(255, 255, 255)`. Clear it afterwards with `localStorage.removeItem('theme')`.   `exercises: READ02-006`
25. On the public page run `document.querySelector('meta[name="color-scheme"]').content` — prints `light dark`. Then open any page under `/library` in the same window and run the same expression — it returns null there, confirming the declaration is scoped to the public tree and does not leak into the dark-locked operator shell.   `exercises: READ02-004`
26. Open `http://127.0.0.1:8788/d/share-e2e-neverminted` in the same light-mode window — the withdrawn page renders, and `getComputedStyle(document.querySelector('[data-public-surface]')).backgroundColor` prints `rgb(255, 255, 255)` there too, confirming the oracle hook covers every public state and not only the document state.   `exercises: READ02-004`
27. Cold cache. Stop the Worker, run `rm -rf packages/web/.wrangler/state`, run `: > packages/platform/.origin-request-log.jsonl`, restart the Worker with `pnpm --filter @holocron/web dev:worker`, then in a second shell run `curl -si http://127.0.0.1:8788/d/share-e2e-long | grep -i '^x-holocron-cache:'` — prints `x-holocron-cache: MISS`, and `grep -c 'share-e2e-long' packages/platform/.origin-request-log.jsonl` prints 1. Two independent witnesses agree the edge cache held 0 entries for that token at request time.   `exercises: EDGE-001, PLAT-006`
28. Negative control for the previous step. Immediately run `curl -si http://127.0.0.1:8788/d/share-e2e-long | grep -i '^x-holocron-cache:'` — prints `x-holocron-cache: HIT`, and `grep -c 'share-e2e-long' packages/platform/.origin-request-log.jsonl` still prints 1. The second request was served from the edge cache without touching the origin, which is what makes the previous step's MISS a proof of coldness rather than a header that always says MISS.   `exercises: EDGE-001, EDGE-003`
29. Run `curl -si http://127.0.0.1:8788/d/share-e2e-long | grep -ci -e '^set-cookie' -e '^location' -e '^vary'` — prints 0, so the document response sets no cookie, redirects nowhere, and carries no Vary. Then `curl -s http://127.0.0.1:8788/d/share-e2e-long | grep -c 'Batch size above 32'` — prints at least 1, proving the prose is in the first server response with zero JavaScript executed.   `exercises: EDGE-001, EDGE-003`
30. Restart the Worker to return to a cold cache, then open a fresh Chrome incognito window, open DevTools, set the Network tab's throttling dropdown to `Fast 3G`, start a Performance panel recording, and load `http://127.0.0.1:8788/d/share-e2e-long`. In the recorded filmstrip, the first frame that shows anything shows document text; no frame anywhere shows a spinner, a skeleton block or a shimmer; and the FCP marker in the Timings track lands on a paragraph of the document body.   `exercises: EDGE-003`
31. On the page still open from the previous step, open the DevTools console and run `document.querySelectorAll('[role=dialog], [class*=skeleton], [class*=shimmer], [class*=spinner]').length` — prints 0; then run `document.cookie` — prints an empty string.   `exercises: EDGE-003`
32. Back on `http://127.0.0.1:8788/d/share-e2e-long`, run `[...document.querySelectorAll('a')].filter(a=>/sign ?in/i.test(a.textContent)).length` and `document.querySelectorAll('[role=dialog]').length` — both print 0, and no cookie banner or install interstitial is visible anywhere on the page.   `exercises: DESIGN-007`
33. Fetch the page with no JavaScript at all: `curl -s http://127.0.0.1:8788/d/share-e2e-long | grep -c 'Edge Inference Cost Curves'` — prints at least 1, proving the title read from Postgres is present in the first server response rather than assembled on the client.   `exercises: READ02-002`
34. Run `pnpm --filter @holocron/web exec playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep "journeys/j-cold-forward"` against the Worker — it runs, reaches the unfurl assertion, and fails there naming UC-READ-03 as the unbuilt dependency. Then run `pnpm exec playwright test --list` with cwd `packages/web` — the listing names exactly two projects, `chromium` and `webkit`, and no third. Finally run `pnpm e2e:web` from the repo root — its summary reports 0 failed and 0 skipped, proving the deliberately red journey is excluded at collection rather than skipped at runtime.   `exercises: READ02-010`
35. Open `http://127.0.0.1:8788/d/share-e2e-figures` in the same light-mode private window — it is still visibly light with all five figures rendered, confirming this sprint did not regress the Sprint 01 reference document.   `exercises: READ02-006`
36. Prove the governed policies bite rather than pass everything. Run `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/public-reader-first-screen.spec.ts --policy .spec/e2e-policy/surface.json --governed` — prints `surface_ok=true` and exits 0. Then run `python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/public-reader-first-screen.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` — prints `coldboot_ok=true` and exits 0.   `exercises: DESIGN-005, DESIGN-007`

#### Tasks

| ID | Title | Agent | Points | Wave | Status |
|---|---|---|---|---|---|
| DESIGN-005 | The public reader's colour-scheme state contract: declare color-scheme, give prose links and the bound title their ink, lift the band's contrast, and buy back the phone measure | `frontend-designer` | 5 | A | ✅ Completed |
| EDGE-001 | Stamp x-holocron-cache: HIT or MISS on the public document response | `cloudflare-workers-implementer` | 2 | A | ✅ Completed |
| PLAT-005 | Seed share-e2e-long from a committed long-form Markdown fixture, with a real publication date and a real citation row | `mastra-implementer` | 8 | A | ✅ Completed |
| PLAT-006 | Project publishedAt through the origin ArticleDoc JSON, with articleHtml() byte-frozen | `mastra-implementer` | 2 | A | ✅ Completed |
| READ02-004 | Give the public surface a stable colour oracle, and declare color-scheme on the public tree only | `nextjs-implementer` | 2 | A | ✅ Completed |
| READ02-011 | Pin the .dark / prefers-color-scheme parity the tokens file claims but never checked | `frontend-designer` | 2 | A | ✅ Completed |
| DESIGN-006 | Provenance band: a token-owned ceiling, a product-owned selector, and the absolute date rendered without losing the machine instant | `frontend-designer` | 3 | B | ✅ Completed |
| EDGE-003 | First paint on a genuinely cold edge cache is server-rendered text with no identity asked | `cloudflare-workers-implementer` | 5 | B | ✅ Completed |
| READ02-002 | Wire the two dropped fields: render documents.title as the page h1, and project published_at through the origin UTC-pinned | `nextjs-implementer` | 3 | B | ✅ Completed |
| READ02-006 | The multi-emulation colour-scheme spec: light, dark, no-preference, and planted dark hints | `nextjs-implementer` | 5 | B | ✅ Completed |
| DESIGN-007 | The cold reader's first screen at 390x844: geometry, typography, and nothing asked of the reader | `frontend-designer` | 8 | C | ✅ Completed |
| DESIGN-008 | The measurable light contract and the token-drift contract, both proved against the shipped stylesheet in a real browser | `frontend-designer` | 5 | C | ✅ Completed |
| READ02-010 | Own journeys/j-cold-forward as a genuinely-red post-integration proof, excluded from the green suite by one harness flag | `nextjs-implementer` | 5 | D | ✅ Completed |

**Waves:** A(21 pts) → B(16 pts) → C(13 pts) → D(5 pts)
**Dark tasks:** READ02-011 (2 pts — GREEN on write and therefore incapable of being a RED proof. I diffed the two blocks again…), READ02-010 (5 pts — The proof this task delivers is a FAILING run, which no human test step can honestly asser…)


#### Next Sprint Tasks

Generated by `/kb-sprint-tasks-plan` on 2026-09-04T00:41:28Z

- [DESIGN-005-the-public-reader-s-colour-scheme-state-contract-declare-color-scheme-give-prose.md](./tasks/sprint-02-the-public-page-follows-the-reader-s-own-colour-scheme/DESIGN-005-the-public-reader-s-colour-scheme-state-contract-declare-color-scheme-give-prose.md)
- [DESIGN-006-provenance-band-a-token-owned-ceiling-a-product-owned-selector-and-the-absolute.md](./tasks/sprint-02-the-public-page-follows-the-reader-s-own-colour-scheme/DESIGN-006-provenance-band-a-token-owned-ceiling-a-product-owned-selector-and-the-absolute.md)
- [DESIGN-007-the-cold-reader-s-first-screen-at-390x844-geometry-typography-and-nothing-asked.md](./tasks/sprint-02-the-public-page-follows-the-reader-s-own-colour-scheme/DESIGN-007-the-cold-reader-s-first-screen-at-390x844-geometry-typography-and-nothing-asked.md)
- [DESIGN-008-the-measurable-light-contract-and-the-token-drift-contract-both-proved-against-t.md](./tasks/sprint-02-the-public-page-follows-the-reader-s-own-colour-scheme/DESIGN-008-the-measurable-light-contract-and-the-token-drift-contract-both-proved-against-t.md)
- [EDGE-001-stamp-x-holocron-cache-hit-miss-on-the-public-document-response.md](./tasks/sprint-02-the-public-page-follows-the-reader-s-own-colour-scheme/EDGE-001-stamp-x-holocron-cache-hit-miss-on-the-public-document-response.md)
- [EDGE-003-first-paint-on-a-genuinely-cold-edge-cache-is-server-rendered-text-with-no-ident.md](./tasks/sprint-02-the-public-page-follows-the-reader-s-own-colour-scheme/EDGE-003-first-paint-on-a-genuinely-cold-edge-cache-is-server-rendered-text-with-no-ident.md)
- [PLAT-005-seed-share-e2e-long-from-a-committed-long-form-markdown-fixture-with-a-real-publ.md](./tasks/sprint-02-the-public-page-follows-the-reader-s-own-colour-scheme/PLAT-005-seed-share-e2e-long-from-a-committed-long-form-markdown-fixture-with-a-real-publ.md)
- [PLAT-006-project-publishedat-through-the-origin-articledoc-json-with-articlehtml-byte-fro.md](./tasks/sprint-02-the-public-page-follows-the-reader-s-own-colour-scheme/PLAT-006-project-publishedat-through-the-origin-articledoc-json-with-articlehtml-byte-fro.md)
- [READ02-002-wire-the-two-dropped-fields-render-documents-title-as-the-page-h1-and-project-pu.md](./tasks/sprint-02-the-public-page-follows-the-reader-s-own-colour-scheme/READ02-002-wire-the-two-dropped-fields-render-documents-title-as-the-page-h1-and-project-pu.md)
- [READ02-004-give-the-public-surface-a-stable-colour-oracle-and-declare-color-scheme-on-the-p.md](./tasks/sprint-02-the-public-page-follows-the-reader-s-own-colour-scheme/READ02-004-give-the-public-surface-a-stable-colour-oracle-and-declare-color-scheme-on-the-p.md)
- [READ02-006-the-multi-emulation-colour-scheme-spec-light-dark-no-preference-and-planted-dark.md](./tasks/sprint-02-the-public-page-follows-the-reader-s-own-colour-scheme/READ02-006-the-multi-emulation-colour-scheme-spec-light-dark-no-preference-and-planted-dark.md)
- [READ02-010-own-journeys-j-cold-forward-as-a-genuinely-red-post-integration-proof-excluded-f.md](./tasks/sprint-02-the-public-page-follows-the-reader-s-own-colour-scheme/READ02-010-own-journeys-j-cold-forward-as-a-genuinely-red-post-integration-proof-excluded-f.md)
- [READ02-011-pin-the-dark-prefers-color-scheme-parity-the-tokens-file-claims-but-never-checke.md](./tasks/sprint-02-the-public-page-follows-the-reader-s-own-colour-scheme/READ02-011-pin-the-dark-prefers-color-scheme-parity-the-tokens-file-claims-but-never-checke.md)
#### Dependencies
- Blocks: Sprint 03 · Dependent on: Sprint 01

#### PRD Coverage
`06-uc-read` (UC-READ-02) · `10-technical-requirements/07-ui-infrastructure` · `11-e2e-testing-criteria`

#### Capability Coverage
- **CAP-AUTH-02**: the no-identity contract holds on a phone in light mode

---

### Sprint 03: A section of a long document is addressable by link
<a id="sprint-03-deep-link-into-a-long-document"></a>

**Sequence:** 3 · **Timeline:** Phase 1 · **Status:** ✅ Accepted (2026-09-08 — gate verified 22/22) · **Fidelity:** committed
**Proposed by:** `nextjs-planner` · `frontend-designer` · `mastra-planner` · `cloudflare-workers-planner` · `trpc-planner` — promoted from provisional by `/kb-sprint-tasks-plan`, authored against the codebase as it is now.
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** A recipient copies the anchor on the seeded long document's "Latency under batch load" heading, opens the copied URL in a second browser with no history, and lands with that heading scrolled into the first screen.
**Entrypoint:** The public reader page `/d/share-e2e-long` at 1440px, then the copied URL opened in a fresh browser context.
**Before (re-validated at promotion):** The anchor mechanic already works — all 14 seeded headings get ids, `HeadingAnchor` emits correct hrefs, `:target` scrolls; the roadmap's original `before` was true about verification and false about capability. Genuinely RED: the gate names `Latency under batch load`, which occurs 0 times in the committed fixture; `DocumentBody` overrides `h2` only, so every `###`/`####` renders with no id while the origin mints ids for h2–h6; the two slug algorithms diverge (the origin DELETES characters outside `[A-Za-z0-9_\s-]`, the web REPLACES runs outside `[a-z0-9]` with `-`, so they agree only when such a character is whitespace-adjacent — `What's next?` → `whats-next` vs `what-s-next`); the origin slugifies in-body `[label](#frag)` hrefs while `DocumentBody` passes them through verbatim; `slugifyText` can return the empty string, so a *verbatim* port would regress the web reader into `id=""`; all 14 gate-document headings slugify identically under both algorithms, so a gate exercising only `share-e2e-long` would pass with risk 48 intact; and no outline is mounted on any route (`TableOfContents.tsx` exists but is `"use client"`). ALREADY GREEN, do not rebuild: the provenance band's length signal, and the scroll-driven progress rail (verified in both chromium and webkit).
**Demonstrates:** UC-READ-04

**Risk 48 is live, not theoretical:** `packages/docs-reader/wrangler.jsonc` holds `docs.holocrnlib.com` as a custom domain today and serves the origin's HTML branch, so every anchor fragment now in circulation was minted by the origin's `slugifyText`. At Sprint 06 `packages/web` inherits that hostname.

**Test Steps:** *(22 — each runnable by a stranger verbatim; full list with expected outputs in [`SPRINT.md`](./tasks/sprint-03-a-section-of-a-long-document-is-addressable-by-link/SPRINT.md))*

1. From the repo root run `pnpm seed:e2e --json`. Then, in a second terminal, start the origin with `bun packages/platform/src/index.ts`, and in a third run `pnpm --filter @holocron/web build:worker && pnpm --filter @holocron/web dev:worker`. EXPECT: the seed's JSON output reports `"documents": 18` and `"seed_version": 16`, and lists exactly the three tokens share-e2e-figures, share-e2e-long and share-e2e-plain. EXPECT: `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:4111/article/share-e2e-long` prints `200` and `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8788/d/share-e2e-long` prints `200`.   `exercises: PLAT-007, PLAT-008`
2. Open a brand-new private/incognito window sized to 1440x900 and go to `http://127.0.0.1:8788/d/share-e2e-long`. Scroll down past the first two sections. EXPECT: the page title reads `Edge Inference Cost Curves` and the THIRD section heading reads exactly `Latency under batch load`. EXPECT: the phrase `Batch size and the knee of the curve` appears nowhere on the page (use the browser's in-page find; it reports 0 matches). EXPECT: further down, the sentence `Batch size above 32 stops improving throughput on the smaller node` is still present, word for word, inside that same section.   `exercises: PLAT-007`
3. Still at 1440x900 on `http://127.0.0.1:8788/d/share-e2e-long`, move the mouse over the heading `Latency under batch load`. EXPECT: a `#` appears immediately to the right of the heading text. Click that `#`. EXPECT: the address bar now ends in `/d/share-e2e-long#latency-under-batch-load`, and the heading has moved to the top of the reading area with its text fully visible rather than hidden behind the top rail.   `exercises: PLAT-007`
4. In the same window go to `http://127.0.0.1:8788/d/share-e2e-plain` and scroll past the hostile-markdown section. EXPECT: a run of deliberately awkward section headings including, word for word, `Section 1.2 delivers the results`, `The batch_size ceiling`, `Précision et coût`, `Cost&energy per token` and `A perf🚀boost per watt`, followed by a smaller `Level three fleet notes` heading and a smaller-still `Level four fleet notes`. EXPECT: a `Jump to` line carrying 8 links. Click each of the 8 links in turn, pressing the browser Back button between clicks. EXPECT: every click scrolls its matching heading to the top of the reading area and puts that heading's fragment in the address bar — for example clicking `précision` leaves the address bar ending in `#prcision-et-cot`. EXPECT: no click leaves the page sitting where it was with nothing moving. (Before this sprint all 8 do nothing; that inert click is the risk-48 failure made visible.)   `exercises: PLAT-008`
5. With the origin still running, run `curl -s -H 'Accept: text/html' http://127.0.0.1:4111/article/share-e2e-plain | grep -c 'id=""'`. EXPECT: it prints `0`. Then run `curl -s -H 'Accept: text/html' http://127.0.0.1:4111/article/share-e2e-plain | grep -c 'href="#section"'`. EXPECT: it prints `1` — the heading that is a single rocket emoji is now addressable and its own jump link points at it, where before this sprint the origin published `id=""` and a link to nowhere.   `exercises: PLAT-009, PLAT-008`
6. With the origin still running, run `curl -s http://127.0.0.1:4111/article/e2e-share-token-00000000-0000-4000-8000-000000000001 | wc -c`. EXPECT: it prints exactly `4026`. Then run `curl -s http://127.0.0.1:4111/article/e2e-share-token-00000000-0000-4000-8000-000000000001 | shasum -a 256 | cut -d' ' -f1`. EXPECT: it prints `8774761a66d76b01f8f38470a09a5781a1e7a9b88253847e10eef44d1e7912b9`, identical to the `sha256` value inside `packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json`. This proves the origin edit did not move the frozen mk6 cutover comparator.   `exercises: PLAT-009`
7. Start the origin: from the repo root run `bun packages/platform/src/index.ts` and leave it running. In a second shell run `curl -s http://127.0.0.1:4111/article/share-e2e-plain | perl -0777 -ne 'while(/<h([2-6])\b[^>]*\bid="([^"]*)"/g){print "$2\n"}' > /tmp/origin-ids.txt; test "$(wc -l < /tmp/origin-ids.txt)" -ge 22 && echo ORIGIN-IDS-AT-LEAST-22` — it prints `ORIGIN-IDS-AT-LEAST-22`. This is the ORIGIN's HTML branch, the exact markup the retiring `packages/docs-reader` Worker serves on docs.holocrnlib.com today, so `/tmp/origin-ids.txt` is the literal set of fragment ids every anchor link now in circulation was minted from.   `exercises: READ04-001, READ04-004`
8. Build and serve the real Worker: `pnpm --filter @holocron/web build:worker`, then in a third shell `pnpm --filter @holocron/web dev:worker` (port 8788). In a fourth shell run `curl -s http://127.0.0.1:8788/d/share-e2e-plain | perl -0777 -ne 'while(/<h([2-6])\b[^>]*\bid="([^"]*)"/g){print "$2\n"}' > /tmp/web-ids.txt; diff /tmp/origin-ids.txt /tmp/web-ids.txt && echo IDENTICAL` — it prints `IDENTICAL` and no diff lines. This is the whole point of the sprint: the rewritten reader mints byte-identical fragment ids to the reader being retired, so no circulating anchor link changes meaning at cutover. TODAY the same two commands print a diff and never `IDENTICAL`: the corpus carries one heading per special character placed INSIDE a word, and the origin deletes that character while the web replaces it with `-`.   `exercises: READ04-001, READ04-004`
9. Run the same comparison against the gate document, which is the CONTROL: `curl -s http://127.0.0.1:4111/article/share-e2e-long | perl -0777 -ne 'while(/<h([2-6])\b[^>]*\bid="([^"]*)"/g){print "$2\n"}' > /tmp/o2.txt; curl -s http://127.0.0.1:8788/d/share-e2e-long | perl -0777 -ne 'while(/<h([2-6])\b[^>]*\bid="([^"]*)"/g){print "$2\n"}' > /tmp/w2.txt; diff /tmp/o2.txt /tmp/w2.txt && wc -l < /tmp/w2.txt` — prints no diff and then `14`. This step passes TODAY as well: all 14 of that document's headings happen to slugify identically under both algorithms. It is here so nobody mistakes it for the proof — the previous step is the step doing the work.   `exercises: READ04-001, READ04-004`
10. Prove every heading level is addressable, not just `h2`: `curl -s http://127.0.0.1:8788/d/share-e2e-plain | perl -0777 -ne 'while(/<h([2-6])\b[^>]*\bid="([^"]*)"/g){print "h$1\n"}' | sort -u | tr '\n' ' '` — prints `h2 h3 h4 `. Then `curl -s http://127.0.0.1:8788/d/share-e2e-plain | grep -c 'id=""'` prints `0` and `curl -s http://127.0.0.1:8788/d/share-e2e-plain | grep -c 'href="#"'` prints `0`. Today the first command prints `h2 ` only, because the renderer overrides `h2` alone and every `###` and `####` renders with no id and no anchor.   `exercises: READ04-001`
11. Prove no in-body jump link dead-ends: `curl -s http://127.0.0.1:8788/d/share-e2e-plain | perl -0777 -ne 'while(/<a[^>]*\bhref="#([^"]+)"/g){print "$1\n"}' | sort -u > /tmp/frags.txt; sort -u /tmp/web-ids.txt > /tmp/ids-sorted.txt; comm -23 /tmp/frags.txt /tmp/ids-sorted.txt | wc -l` — prints `0`, meaning every `#`-fragment link on the page points at a heading that is really there. Today it prints `1` or more: the corpus's `[label](#Fragment)` link is passed through verbatim by the web while the heading id is lower-cased, so the link works on the old reader and dead-ends on the new one.   `exercises: READ04-001, READ04-004`
12. Open a browser profile with JavaScript DISABLED and, in a fresh private window, load `http://127.0.0.1:8788/d/share-e2e-long#latency-under-batch-load` as the very first request that profile has ever made. The page paints the article and the heading `Latency under batch load` is on screen without you scrolling, sitting just below the top edge rather than tucked under the progress rail. Now scroll to the top yourself: the same heading is off-screen. That is what makes the landing a real fragment resolution rather than an artefact of a short page.   `exercises: READ04-001, READ04-005`
13. In a normal JavaScript-enabled fresh private window at 1440px wide, load `http://127.0.0.1:8788/d/share-e2e-long#latency-under-batch-load` and in the DevTools console paste: `const h=[...document.querySelectorAll('h2')].find(e=>e.textContent.includes('Latency under batch load')); const a=h.querySelector('a[href^="#"]'); const r=h.getBoundingClientRect(); [a.getAttribute('href'), a.href, r.top>=3 && r.bottom<=window.innerHeight]` — it prints `["#latency-under-batch-load", "http://127.0.0.1:8788/d/share-e2e-long#latency-under-batch-load", true]`. The second value is the browser's own resolution of the anchor against the page's base URL: served from https://docs.holocrnlib.com the identical markup resolves to `https://docs.holocrnlib.com/d/share-e2e-long#latency-under-batch-load`, which is the address the recipient hands on.   `exercises: READ04-005`
14. Do what the recipient actually does. On that same page hover the heading `Latency under batch load` — a dim `#` appears to its right. Right-click that `#`, choose Copy Link Address, then open a brand-new private window with no history, paste into the address bar and press Enter. The document loads and that heading is on screen without scrolling. Nothing was installed, no permission prompt appeared, and the copy was performed by the browser rather than by page script — which is why the product ships no clipboard code on the public reader.   `exercises: READ04-005`
15. Back at 1440px on `http://127.0.0.1:8788/d/share-e2e-long`, without scrolling, you can read a list of the document's section titles beside the reading column, and the band above the article shows a reading time and a word count. In the console paste: `const n=document.querySelector('[data-document-outline]'); const ls=[...n.querySelectorAll('a')]; const ids=[...document.querySelectorAll('.typeset h2[id]')].map(h=>h.id); [ls.length, ids.length, n.getBoundingClientRect().top < window.innerHeight, JSON.stringify(ls.map(a=>a.getAttribute('href').slice(1)))===JSON.stringify(ids)]` — it prints `[14, 14, true, true]`. Fourteen entries, reachable on the first screen, every entry pointing at an id really on the page, in the same order. Today the first expression is `null` and the snippet throws, because no outline is mounted on any route.   `exercises: READ04-002, READ04-001`
16. Click the outline entry `Memory bandwidth: the quiet ceiling`. The address bar gains `#memory-bandwidth-the-quiet-ceiling`, that heading scrolls to the top of the reading area, and the heading itself is visibly marked while the others stay plain. Reload the same URL in the JavaScript-DISABLED profile from the earlier step: the scroll and the marking both still happen, because neither is bound to a script.   `exercises: READ04-002`
17. Prove the outline is derived rather than decoration, twice over. First, still at 1440px, load `http://127.0.0.1:8788/d/mcp-00000000-0000-4000-8000-b0000000000a` (the seeded document with no headings at all): no outline appears anywhere, no empty bordered box sits in the margin, and no `#` affordance hovers over the paragraph. In the console `[document.querySelectorAll('[data-document-outline]').length, document.querySelectorAll('.typeset a[href^="#"]').length]` prints `[0, 0]`, while the page still reads `Seeded e2e document #10 in category libraries for Maestro Zero reads.` Second, narrow the window to 1439px on `/d/share-e2e-long` and reload: `getComputedStyle(document.querySelector('[data-document-outline]')).display` prints `none` — the outline is removed from the page below 1440px, not merely pushed off-screen.   `exercises: READ04-002`
18. In DevTools set a custom device size of 390 x 844 and load `http://127.0.0.1:8788/d/share-e2e-long`. Paste: `const el=document.querySelector('[data-reading-progress]'); const read=()=>+(new DOMMatrixReadOnly(getComputedStyle(el).transform).a*100).toFixed(1); const H=document.documentElement.scrollHeight-window.innerHeight; const out=[]; for(let i=0;i<10;i++){window.scrollTo(0,Math.round(H*i/9)); out.push(read())} [el!==null, out[0]<=2, out[9]>=98, out.every((v,i)=>i===0||v>=out[i-1]), out]` — it prints `[true, true, true, true, [...]]` with ten non-decreasing numbers running from about 0 to about 100. Today the first expression is `null`: the rail exists but carries no product-owned selector, only a styling class a restyle would silently delete.   `exercises: READ04-003`
19. Back in Chrome's device toolbar at `iPhone 14` (390 x 844) on `http://127.0.0.1:8788/d/share-e2e-long`, paste this ten-sample sweep into the console: `await (async()=>{const f=document.querySelector('[data-reading-progress]');const max=document.documentElement.scrollHeight-innerHeight;const out=[];for(let i=0;i<10;i++){scrollTo(0,Math.round(max*i/9));await new Promise(r=>setTimeout(r,200));const t=getComputedStyle(f).transform;out.push(t==='none'?'NONE':+(+t.match(/matrix\(([^)]+)\)/)[1].split(',')[0]).toFixed(3));}console.log(JSON.stringify(out));})()` — prints ten numbers, the first at most 0.02, the last at least 0.98, and never decreasing (expected approximately `[0,0.111,0.222,0.333,0.444,0.556,0.667,0.778,0.889,1]`). Today the same paste throws `TypeError: f is null`, because nothing on the page carries `data-reading-progress`.   `exercises: READ04-006, READ04-003`
20. Still on that phone-emulated page, open the Rendering panel (Cmd-Shift-P, type `Show Rendering`), set `Emulate CSS media feature prefers-reduced-motion` to `reduce`, and hard-reload. In the console run `[matchMedia('(prefers-reduced-motion: reduce)').matches, getComputedStyle(document.querySelector('[data-reading-progress]')).animationDuration]` — prints `[true, "0.00001s"]`, confirming the blanket reduced-motion override really is applied to the rail. Then re-paste the ten-sample sweep from the previous step — it prints the SAME ten-value ramp. It must not print ten `1`s (the duration collapsed the timeline) and must not print ten `0`s (the rail was removed under reduced motion).   `exercises: READ04-006`
21. On the same phone-emulated page, prove the progress signal is chrome and not part of the reading column: paste `const p=document.querySelector('[data-reading-progress]'); const r=p.getBoundingClientRect(); const t=document.querySelector('.typeset').getBoundingClientRect(); [p.closest('.typeset')===null, p.closest('.measure')===null, Math.round(r.width), Math.round(t.width), Math.round(r.left) < Math.round(t.left)]` — prints `[true, true, 390, <a number at most 360>, true]`. The rail spans the whole 390 px viewport and starts left of the prose; the reading measure is narrower and inset by the phone gutter.   `exercises: READ04-006`
22. On the same phone-emulated page, prove no desktop navigation furniture reached the phone: paste `const o=document.querySelector('[data-document-outline]'); [o!==null, getComputedStyle(o).display, Math.round(o.getBoundingClientRect().height)]` — prints `[true, "none", 0]`. The outline exists in the markup but is removed from the layout and the accessibility tree below 1440 px, so it adds zero height between the provenance band and the first line of prose. Scroll back to the top and confirm by eye: title, then the `25 min · 4,924 words` band, then the article's own prose — nothing else.   `exercises: READ04-006, READ04-002`

**Dark tasks:** DESIGN-010 (2 pts) — 2 of 29 points, 6.9%. No locked flow covers tap-target geometry or touch activation.

#### Tasks

| ID | Title | Agent | Type | Points | Wave | Status |
|----|-------|-------|------|--------|------|--------|
| PLAT-007 | Rename the gate heading to `Latency under batch load` and pin it so it cannot drift | mastra-implementer | INFRA | 2 | A | ✅ Completed |
| PLAT-009 | Give the origin's `slugifyText` a `|| 'section'` fallback, and re-prove the sprint29 byte-frozen comparator | mastra-implementer | FEATURE | 1 | A | ✅ Completed |
| READ04-003 | Give the reading-progress rail a product-owned measurement hook | nextjs-implementer | FEATURE | 2 | A | ✅ Completed |
| DESIGN-010 | The anchor affordance at both pointer types: keep the coarse-pointer glyph and give it the 44px floor it never had | frontend-designer | DESIGN | 2 | A | ✅ Completed |
| PLAT-008 | Character-class slug-divergence corpus into document 11, with origin-minted jump links that dead-end today | mastra-implementer | INFRA | 3 | B | ✅ Completed |
| READ04-001 | One heading-id module for the whole web package: port `slugifyText` verbatim, address h2 through h6, and slugify in-body fragment hrefs | nextjs-implementer | FEATURE | 5 | C | ✅ Completed |
| READ04-002 | The document outline as server-rendered furniture: de-client `TableOfContents` and mount it in the >=1440px gutter | nextjs-implementer | FEATURE | 3 | D | ✅ Completed |
| READ04-004 | Pin origin-to-web fragment parity across two live processes — the proof the gate document cannot give | nextjs-implementer | FEATURE | 3 | D | ✅ Completed |
| READ04-005 | The reference flow: a forwarded section link lands cold, in a fresh context, with JavaScript off | nextjs-implementer | FEATURE | 5 | E | ✅ Completed |
| READ04-006 | The phone proof: a monotonic ten-sample progress sweep at 390x844, repeated under reduced motion, with the rail outside the measure and the desktop outline absent | frontend-designer | FEATURE | 3 | E | ✅ Completed |

**Waves:** A(7 pts) → B(3) → C(5) → D(6) → E(8) — derived by topological sort from the tasks' own `depends_on` · 10 tasks · 29 points · 1 dark · avg quality 106/115

#### Next Sprint Tasks

Generated by `/kb-sprint-tasks-plan` on 2026-09-06T07:50:16.212057Z

- DESIGN-010-the-anchor-affordance-at-both-pointer-types-keep-the-coarse-pointer-glyph-and.md
- PLAT-007-rename-the-gate-heading-to-latency-under-batch-load-and-pin-it-so-it-cannot-dr.md
- PLAT-008-character-class-slug-divergence-corpus-into-document-11-with-origin-minted-jum.md
- PLAT-009-give-the-origin-s-slugifytext-a-section-fallback-and-re-prove-the-sprint29-byt.md
- READ04-001-one-heading-id-module-for-the-whole-web-package-port-slugifytext-verbatim-addr.md
- READ04-002-the-document-outline-as-server-rendered-furniture-de-client-tableofcontents-an.md
- READ04-003-give-the-reading-progress-rail-a-product-owned-measurement-hook.md
- READ04-004-pin-origin-to-web-fragment-parity-across-two-live-processes-the-proof-the-gate.md
- READ04-005-the-reference-flow-a-forwarded-section-link-lands-cold-in-a-fresh-context-with.md
- READ04-006-the-phone-proof-a-monotonic-ten-sample-progress-sweep-at-390x844-repeated-unde.md

#### Dependencies
- Blocks: — · Dependent on: Sprints 01, 02

#### PRD Coverage
`06-uc-read` (UC-READ-04) · `10-technical-requirements/08-technical-risks` (risk 48) · `11-e2e-testing-criteria` (T-READ-015)

#### Capability Coverage
- **CAP-EDGE-01** *(restated at promotion)*: a heading fragment minted by the origin renderer resolves to the same heading when the same document is served by the web renderer — proven across both live processes on an adversarial heading corpus. The roadmap's earlier "identically on both mounts of the shared renderer" is unprovable this sprint: the authed `/library/[documentId]` mount's `getDocument()` returns `null` unconditionally (risk 49), and binding it today would ship an unauthenticated read of the private library. Sprint 07 owns it.

---

### Sprint 04: A share link previews as a research write-up before it is opened
<a id="sprint-04-a-pasted-link-unfurls-with-a-hero-image"></a>

**Sequence:** 4 · **Timeline:** Phase 1 · **Status:** ✅ Accepted (2026-09-10 — gate verified 18/18) · **Fidelity:** committed
**Proposed by:** `nextjs-planner` · `frontend-designer` · `shadcn-ai-elements-planner` · `cloudflare-workers-planner` — promoted from provisional by `/kb-sprint-tasks-plan` (all four lenses DELIVERED; merged to 7 tasks / 18 pts), authored against the codebase as it is now.
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** A crawler fetching the seeded share URL receives an `og:image` whose URL returns HTTP 200 with a content-type beginning `image/` and a non-zero body length.
**Entrypoint:** Raw HTTP against the public reader page — `curl` with a Slackbot user-agent to `/d/share-e2e-figures`, then `curl` of the `og:image` URL it advertises.
**Before (re-validated at promotion, observed 2026-09-08 by all four lenses):** A crawler fetching `http://127.0.0.1:8788/d/share-e2e-figures` gets a head with ZERO og/twitter tags — `packages/web/app/(public)/d/[token]/page.tsx` exports no `generateMetadata` and `app/(public)/layout.tsx` sets only `viewport`; `packages/web/e2e/j-cold-forward.spec.ts` pins this red verbatim ("the raw HTML carries zero og:title meta elements"). No `opengraph-image` route exists anywhere under `packages/web/app`; `UnfurlCard.tsx` is the Tailwind/DOM pixel-review preview only (Satori ignores its classes). The renderer stack is present but unwired (next 16.3.3 pulls @vercel/og + satori + resvg-wasm into the lockfile; vinext 1.0.0-beta.8 claims next/og support — unproven here, gated by task). The origin ArticleDoc carries no `updatedAt` (`packages/platform/src/http/article.ts`), so nothing can key an immutable card URL. The locked scenarios' title literals are fiction against today's seed: `Edge Inference Cost Curves` is share-e2e-long's title (document 18, `seed-e2e.ts:212`) while share-e2e-figures serves `E2E Document 12 (ai-roi)` (`seed-e2e.ts:1019`), and `Usage-based billing rollout` exists nowhere in packages/platform/src. The gate is genuinely RED today.
**Demonstrates:** UC-READ-03

> `frontend-designer`: the withdrawn unfurl variant is a **confidentiality** behaviour, not cosmetic — without it a revoked link keeps leaking its title through a chat client's cached unfurl. The variant SHIPS this sprint (READ03-003/004); its dedicated proof is holdout + Sprint 05's. The hero comes from the same markdown rewrite pass that emits body `img src`, so `og:image` can never point at an asset the page cannot serve.

#### Test Steps

*(18 — each runnable by a stranger verbatim; full list with expected outputs in [`SPRINT.md`](./tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/SPRINT.md))*

1. From the repo root run `pnpm seed:e2e --json` — it exits 0, reports `"documents": 18` and `"seed_version": 17`, and lists the tokens share-e2e-figures, share-e2e-long and share-e2e-plain. In a second terminal start the origin with `bun packages/platform/src/index.ts`, and in a third run `pnpm --filter @holocron/web build:worker && pnpm --filter @holocron/web dev:worker`. EXPECT: `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:4111/article/share-e2e-figures` prints `200` and `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8788/d/share-e2e-figures` prints `200`.   `exercises: PLAT-011`
2. Run `psql "$DATABASE_URL" -tAc "SELECT title FROM documents WHERE share_token IN ('share-e2e-figures','share-e2e-plain') ORDER BY share_token"` — prints exactly two lines, `Edge Inference Cost Curves` then `Usage-based billing rollout`. Today it prints `E2E Document 12 (ai-roi)` and `E2E Document 11 (competitive-analysis)`.   `exercises: PLAT-011`
3. Run `curl -s -H 'Accept: application/json' http://127.0.0.1:4111/article/share-e2e-figures | jq -r '.updatedAt // "MISSING"'` — prints an ISO-8601 instant beginning `20`, never `MISSING` and never `null`. Today it prints `MISSING`, because the origin ArticleDoc projects no updatedAt.   `exercises: PLAT-010`
4. Prove the incumbent HTML branch stayed byte-frozen through that projection change: run `curl -s http://127.0.0.1:4111/article/e2e-share-token-00000000-0000-4000-8000-000000000001 | wc -c` — prints exactly `4026`, and `curl -s http://127.0.0.1:4111/article/e2e-share-token-00000000-0000-4000-8000-000000000001 | shasum -a 256 | cut -d' ' -f1` prints `8774761a66d76b01f8f38470a09a5781a1e7a9b88253847e10eef44d1e7912b9`, identical to the sha256 inside `packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json`.   `exercises: PLAT-010`
5. Run `curl -s -A 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)' http://127.0.0.1:8788/d/share-e2e-figures -o /tmp/fig-head.html` — then `grep -c 'property="og:' /tmp/fig-head.html` prints at least 5 (today it prints 0), `grep -o 'property="og:title" content="[^"]*"' /tmp/fig-head.html` prints `property="og:title" content="Edge Inference Cost Curves"`, and `grep -c 'property="og:title"' /tmp/fig-head.html` prints exactly `1`.   `exercises: READ03-001, PLAT-011`
6. Run `grep -o 'property="og:description" content="[^"]*"' /tmp/fig-head.html | sed 's/.*content="//;s/"$//' > /tmp/fig-desc.txt` — `grep -c 'This seeded article verifies' /tmp/fig-desc.txt` prints 1 and `awk '{print length}' /tmp/fig-desc.txt` prints a number from 60 to 200: the description is the document's real markdown-stripped opening prose, never the title string and never the site-wide placeholder. Then `grep -o 'name="twitter:card" content="[^"]*"' /tmp/fig-head.html` prints `name="twitter:card" content="summary_large_image"` and `grep -c -e 'name="twitter:title"' -e 'name="twitter:description"' /tmp/fig-head.html` prints 2.   `exercises: READ03-001`
7. Run `OG=$(grep -o 'property="og:image" content="[^"]*"' /tmp/fig-head.html | sed 's/.*content="//;s/"$//'); echo "$OG"` — it prints an absolute URL beginning `http://127.0.0.1:8788/d/share-e2e-figures/opengraph-image?v=` (the composed card URL, never a raw `/assets/` address; DECLARED DEVIATION: the locked scenario's absolute-https/docs.holocrnlib.com literal becomes observable at Sprint 06's PUBLIC_DOCS_ORIGIN cutover, per the sprint-03 precedent). Then run `curl -s -o /tmp/fig-card.png -w '%{http_code} %{content_type} %{size_download}' "$OG"` — it prints `200 image/png` followed by a byte count greater than 1000, and `file /tmp/fig-card.png` prints a line containing `PNG image data, 1200 x 630`. This is the sprint gate.   `exercises: READ03-004`
8. Run `grep -o 'property="og:url" content="[^"]*"' /tmp/fig-head.html` — it prints `property="og:url" content="http://127.0.0.1:8788/d/share-e2e-figures"`, and `grep -o '<link rel="canonical" href="[^"]*"' /tmp/fig-head.html` prints that same absolute URL. Then run `A=$(grep -o 'property="article:published_time" content="[^"]*"' /tmp/fig-head.html | sed 's/.*content="//;s/"$//'); B=$(curl -s http://127.0.0.1:8788/d/share-e2e-figures | grep -o '<time datetime="[^"]*"' | sed 's/.*datetime="//;s/"$//'); [ "$A" = "$B" ] && echo PUBLISHED-TIME-AGREES` — it prints `PUBLISHED-TIME-AGREES` (the og instant and the page's own <time> are one source, not two).   `exercises: READ03-001`
9. Prove the head is derived, not hardcoded: run `curl -s -A 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)' http://127.0.0.1:8788/d/mcp-00000000-0000-4000-8000-b0000000000a | grep -o 'property="og:title" content="[^"]*"'` — it prints `property="og:title" content="E2E Document 10 (libraries)"`, a DIFFERENT title for a different token; a site-wide default would repeat the figures document's title here.   `exercises: READ03-001`
10. Prove the card's hero is an asset the page itself serves, chosen by the same rewrite pass that emits the body img src: run `curl -s http://127.0.0.1:8788/d/share-e2e-figures | grep -o 'src="[^"]*assets/[^"]*"' | head -1` — it prints the page's first body-figure URL beginning `/d/share-e2e-figures/assets/`, and `curl -s -o /dev/null -w '%{http_code} %{content_type}' 'http://127.0.0.1:8788<d/<that-path>'` — it prints `200 image/png`. Then open `/tmp/fig-card.png` side by side with `http://127.0.0.1:8788/d/share-e2e-figures` in a browser — the chart contained on the card's right panel is the article's FIRST figure, complete and uncropped, never centre-cropped to fill.   `exercises: READ03-004, READ03-003`
11. Run `curl -s -D - -o /dev/null "$OG" | grep -i -e '^cache-control:' -e '^cloudflare-cdn-cache-control:'` — it prints exactly `cache-control: public, max-age=31536000, immutable` and `cloudflare-cdn-cache-control: max-age=31536000`: the versioned card URL is immutable because its ?v= key (updatedAt) changes when the document does, which is what lets the page keep its own `public, max-age=60` posture without ever advertising a stale card. Then `curl -s -D - -o /dev/null "$OG" | grep -ci -e '^set-cookie' -e '^vary'` — it prints 0: the unfurl image path is identity-free.   `exercises: READ03-004`
12. Cold cache for the image route, mirroring Sprint 02's step-27 procedure: stop the Worker, run `rm -rf packages/web/.wrangler/state`, restart it with `pnpm --filter @holocron/web dev:worker`, then run `OG=$(curl -s -A 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)' http://127.0.0.1:8788/d/share-e2e-figures | grep -o 'property="og:image" content="[^"]*"' | sed 's/.*content="//;s/"$//'); curl -si "$OG" | grep -i '^x-holocron-cache:'` — it prints `x-holocron-cache: MISS`. Immediately repeat the same curl — it prints `x-holocron-cache: HIT`, the negative control proving the MISS was a real cold-cache observation and not a header that always says MISS.   `exercises: READ03-004`
13. Open `/tmp/fig-card.png` in Preview — you see a 1200x630 card with a DARK background field (never white: a raster cannot read prefers-color-scheme), a 4px accent bar across the top, the title `Edge Inference Cost Curves` in light type on the LEFT within a 58% column, and on the RIGHT the document's first chart inside a thin facet frame with one cut corner — and no body-prose sentence rendered anywhere on the image (the description lives in the meta tags, not on the card).   `exercises: READ03-003, READ03-002`
14. Run `curl -s -A 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)' http://127.0.0.1:8788/d/share-e2e-plain -o /tmp/plain-head.html` — `grep -o 'property="og:title" content="[^"]*"' /tmp/plain-head.html` prints `property="og:title" content="Usage-based billing rollout"`, `grep -o 'property="og:description" content="[^"]*"' /tmp/plain-head.html | sed 's/.*content="//;s/"$//' | awk '{print length}'` prints at least 60, `grep -c 'property="og:description" content="Seeded e2e document #11' /tmp/plain-head.html` prints 1 (real prose, never the title repeated), and `grep -c 'alert(' /tmp/plain-head.html` prints 0 — the hostile-markdown corpus never reaches the head. Then `grep -c 'property="og:image"' /tmp/plain-head.html` prints exactly 1 (this sprint ships the designed no-hero composed card — the scenario's stronger exactly-1-resolving branch), and `curl -s http://127.0.0.1:8788/d/share-e2e-plain | grep -c '<img'` prints 0: the plain document still carries zero figures anywhere.   `exercises: READ03-001, PLAT-011`
15. Run `OGP=$(grep -o 'property="og:image" content="[^"]*"' /tmp/plain-head.html | sed 's/.*content="//;s/"$//'); curl -s -o /tmp/plain-card.png -w '%{http_code} %{content_type} %{size_download}' "$OGP"` — it prints `200 image/png` followed by a byte count greater than 1000, and `file /tmp/plain-card.png` prints a line containing `PNG image data, 1200 x 630` — never a 404, never an empty value. Then run `cmp -s /tmp/fig-card.png /tmp/plain-card.png || echo CARDS-DIFFER` — it prints `CARDS-DIFFER`: the variant is chosen per document, not one static site-wide image.   `exercises: READ03-004, READ03-003`
16. Open `/tmp/plain-card.png` in Preview — you see the no-hero composition: the same dark field and accent bar, the title `Usage-based billing rollout` spanning the full width in one large left-aligned block, NO right-hand image panel anywhere, and one very faint large facet glyph at roughly 8% opacity anchored bottom-right — a card worth clicking, not an error and not a blank.   `exercises: READ03-003, READ03-002`
17. Play back the locked core flow: `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-metadata.spec.ts --project=chromium --grep "UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata"` against the running Worker — it exits 0 and reports 1 passed, and its captured card bytes land under `.tmp/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/e2e-evidence/`. Before this sprint's tasks land, the identical command exits non-zero naming the absent og metadata (that red capture is the flow's red_proof).   `exercises: READ03-005`
18. Play back the locked edge flow: `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts --project=chromium --grep "UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking"` against the running Worker — it exits 0 and reports 1 passed, with its head capture landing under the same evidence tree; the pre-implementation run fails on the absent og:title for the plain document (that log is the red_proof).   `exercises: READ03-005`


**Dark tasks:** none

#### Tasks

| ID | Title | Agent | Type | Points | Wave | Status |
|----|-------|-------|------|--------|------|--------|
| PLAT-010 | Project documents.updated_at through the origin ArticleDoc JSON, articleHtml() byte-frozen | mastra-implementer | INFRA | 1 | A | ✅ Completed |
| PLAT-011 | Retitle the two unfurl fixtures to the locked scenarios' literals, bodies byte-identical | mastra-implementer | INFRA | 1 | A | ✅ Completed |
| READ03-002 | The OG card's resolved-token bridge: design tokens as Satori-readable constants, pinned by parity | frontend-designer | DESIGN | 2 | A | ✅ Completed |
| READ03-001 | The unfurl head: generateMetadata on /d/[token] plus one pure derivation module (og/twitter set, sentence-bounded description, versioned og:image URL, shared hero nomination) | nextjs-implementer | FEATURE | 3 | B | ✅ Completed |
| READ03-003 | The 1200x630 inline-style Satori composition: hero contain, no-hero, withdrawn-neutral, embedded font — UnfurlCard stays unwired | frontend-designer | DESIGN | 3 | B | ✅ Completed |
| READ03-004 | The /d/[token]/opengraph-image route handler: ImageResponse under vinext, route-owned immutable cache + x-holocron-cache stamp, ungated by construction | cloudflare-workers-implementer | FEATURE | 5 | C | ✅ Completed |
| READ03-005 | The sprint-04 e2e lane: one RED-first spec per locked flow under e2e/sprint-04/, governed by the surface and coldboot policies | nextjs-implementer | FEATURE | 3 | D | ✅ Completed |

**Waves:** A(4 pts) → B(6 pts) → C(5 pts) → D(3 pts) — derived by topological sort from the tasks' own `depends_on` · 7 tasks · 18 points · 0 dark

#### Next Sprint Tasks

Generated by `/kb-sprint-tasks-plan` on 2026-09-08T17:42:35Z

- PLAT-010-project-documentsupdatedat-through-the-origin-articledoc-jso.md
- PLAT-011-retitle-the-two-unfurl-fixtures-to-the-locked-scenarios-lite.md
- READ03-001-the-unfurl-head-generatemetadata-on-dtoken-plus-one-pure-der.md
- READ03-002-the-og-cards-resolved-token-bridge-design-tokens-as-satori-r.md
- READ03-003-the-1200x630-inline-style-satori-composition-hero-contain-no.md
- READ03-004-the-dtokenopengraph-image-route-handler-imageresponse-under.md
- READ03-005-the-sprint-04-e2e-lane-one-red-first-spec-per-locked-flow-un.md

#### Next Sprint Tasks

Generated by `/kb-sprint-tasks-plan` on 2026-09-10T20:40:00Z

- DESIGN-009-the-withdrawn-state-as-a-designed-reader-state-two-tier-copy.md
- EDGE-004-sprint-05-lane-part-2-the-negative-cache-proof-spec-404-head.md
- PLAT-012-seed-document-19-share-e2e-revoked-a-published-ordinary-fixt.md
- PLAT-013-the-real-api-revocation-driver-revoke-e2e-shared-document-mj.md
- READ05-001-sprint-05-lane-part-1-the-real-api-revocation-fixture-helper.md

#### Load-bearing decisions carried from the promotion merge

- **Retitle, don't deviate, on the seed literals** — two lenses proposed retitling documents 11/12 to the scenario literals (`shadcn-ai-elements-planner`, `cloudflare-workers-planner`), two proposed asserting the real titles under DECLARED DEVIATIONs (`nextjs-planner`, `frontend-designer`). Retitle won: title-only, bodies byte-identical (the golden corpus and canonical-fixture contract digest content, not titles), and the locked `must_observe` literals become literally observable. Documents 12 and 18 now share the title `Edge Inference Cost Curves`; no test pins either old generated title.
- **Immutable card cache keyed on `?v=<updatedAt>`** (`cloudflare-workers-planner`): the versioned og:image URL is immutable BECAUSE its key changes when the document does, which is what lets the page keep its 60-second revocation posture without ever advertising a stale card. Costs one platform projection task (PLAT-010) and supersedes `article-provenance-projection.test.ts`'s exact-seven-keys pin; the frozen 4026-byte sprint-29 comparator is untouched (articleHtml ignores updatedAt, same guarantee PLAT-006 gave publishedAt).
- **A plain route handler, NOT the `opengraph-image.tsx` file convention** (`cloudflare-workers-planner` + `nextjs-planner`): the convention hides header ownership; this route must own `Cache-Control` + `Cloudflare-CDN-Cache-Control` + the `x-holocron-cache` stamp exactly like its sibling `assets/[id]/route.ts`. The route is ungated by NOT matching `proxy.ts`'s `/d/:token` matcher — do not widen the matcher (risk 15).
- **The card is dark in BOTH themes, contain never cover, description never on the image** (`frontend-designer`, all four concurred): a raster cannot read prefers-color-scheme; a centre-cropped chart in an unfurl renderer is the reputational damage this rewrite exists to end; Slack/iMessage render the description as their own text.
- **Remaining DECLARED DEVIATION**: the scenarios' absolute-https/`docs.holocrnlib.com` og:image and og:url literals are unobservable at the harness origin until Sprint 06's `PUBLIC_DOCS_ORIGIN` — the sprint-03 precedent; recorded in both flow descs; `.spec/scenarios/UC-READ-03/` is NOT edited.

#### Dependencies
- Blocks: — · Dependent on: Sprint 01

#### PRD Coverage
`06-uc-read` (UC-READ-03) · `10-technical-requirements/07-ui-infrastructure` · `11-e2e-testing-criteria` (T-READ-013)

#### Capability Coverage
- **CAP-EDGE-01**: the unfurl path is ungated and edge-cacheable — the image route never enters proxy.ts's matcher (route-owned headers exactly like the sibling asset route), and the versioned card URL is immutable while the page keeps its 60s revocation posture.

---

### Sprint 05: A withdrawn document is explained calmly and cached at the edge
<a id="sprint-05-a-revoked-link-stops-reaching-the-device"></a>

**Sequence:** 5 · **Timeline:** Phase 1 · **Status:** ✅ Accepted (2026-09-12 — gate verified 13/13) · **Fidelity:** committed
**Proposed by:** `nextjs-planner` · `cloudflare-workers-planner` · `frontend-designer` · `mcp-planner` — promoted from provisional by `/kb-sprint-tasks-plan` (all four lenses DELIVERED; merged to 5 tasks / 13 pts), authored against the codebase as it is now.
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** Twenty repeat visits to a share link revoked through the real platform API produce exactly one `GET /article/` entry in the device's origin access log.
**Entrypoint:** The public reader page `/d/share-e2e-revoked` on the built Worker (`pnpm --filter @holocron/web build:worker && pnpm --filter @holocron/web dev:worker`, port 8788), requested 20 times after the first request warms the cache, with the origin's access log tailing (`HOLO_ORIGIN_REQUEST_LOG=1 HOLO_KEY_MCP=e2e-revoke-mcp-key bun packages/platform/src/index.ts` → `packages/platform/.origin-request-log.jsonl`).
**Before (re-validated at promotion, observed 2026-09-10 by all four lenses):** The roadmap's `before` is STALE — the negative-cache mechanism already landed in sprint-02: `packages/web/proxy.ts:198-230` writes status 200 AND 404 into `caches.default` with the exact pair (`public, max-age=60, s-maxage=60` + `Cloudflare-CDN-Cache-Control: max-age=60`), stamps `x-holocron-cache: MISS|HIT`, and hard-fails every other status to no-store; `worker/document-response.ts` strips Vary and downgrades outage-200s to 502/no-store; `page.tsx:170` maps an origin-404 to `notFound()`; the 404 status, withdrawn literal and opaque surface are already proven client-side for a NEVER-MINTED token (`public-reader-page.spec.ts:530-565`, `colour-scheme.spec.ts:352-376`, `verify-public-cache.mjs:394-420`). What is GENUINELY RED for a REVOKED document: (a) no fixture — `seed-e2e.ts` (E2E_SEED_VERSION=17, 18 documents, count pinned in ~9 test places) mints only share-e2e-figures/long/plain + one mcp- token, and `share_document` cannot mint a chosen literal, so the locked scenarios' publish→confirm→unshare start_state is unbuildable; (b) no real-API drive — the ONLY unshare surface in the platform is the MCP tool `unshare_document` at `POST /mcp` (`executor.ts:1786-1804`: is_public=false AND share_token=NULL; scoped-key gate `scoped-key.ts:78-79`), there is no HTTP unshare route (`hono-app.ts:1067` is publish-only), nothing drives it against a running origin (`j-cold-forward.spec.ts:490-492` documents the gap), and `HOLO_KEY_MCP` is set NOWHERE locally so `POST /mcp` 401s every bearer; (c) the withdrawn copy fails the locked oracle — `not-found.tsx` renders ONE 34-character line against the scenario's `body text length > 40` must_observe, with no deliberate-withdrawal wording (AC-2), the tab title falls through to `<title>holocron</title>` (`page.tsx:153` returns {} on the withdrawn branch), and `colour-scheme.spec.ts:365` pins the incumbent sentence; (d) zero revoked-token coverage — no sprint-05 lane exists and the origin access-log channel has never been used as a withdrawn-link oracle.
**Demonstrates:** UC-READ-05

#### Test Steps

*(13 — each runnable by a stranger verbatim; full list with expected outputs in [`SPRINT.md`](./tasks/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/SPRINT.md))*

1. From the repo root run `pnpm seed:e2e --json` — it exits 0, reports `"documents": 19` and `"seed_version": 18`, and lists the tokens share-e2e-figures, share-e2e-long, share-e2e-plain AND share-e2e-revoked. In a second terminal start the origin with `HOLO_ORIGIN_REQUEST_LOG=1 HOLO_KEY_MCP=e2e-revoke-mcp-key bun packages/platform/src/index.ts` (leave running). In a third run `pnpm --filter @holocron/web build:worker && pnpm --filter @holocron/web dev:worker` (leave running), then `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8788/d/share-e2e-figures` — it prints `200` (the stack is up; the revoked token is deliberately never fetched through the worker before revocation).   `exercises: PLAT-012`
2. Run `psql "$DATABASE_URL" -tAc "SELECT is_public, share_token FROM documents WHERE share_token = 'share-e2e-revoked'"` — it prints exactly `t|share-e2e-revoked` (the fixture is seeded PUBLIC; revocation happens only through the real platform API in the next step). Then `psql "$DATABASE_URL" -tAc "SELECT count(*) FROM documents WHERE share_token LIKE 'share-e2e%'"` — it prints `4`.   `exercises: PLAT-012`
3. Revoke through the real platform API: run `HOLO_KEY_MCP=e2e-revoke-mcp-key VERIFY_ORIGIN_URL=http://127.0.0.1:4111 bun packages/web/scripts/revoke-e2e-shared-document.mjs` — it exits 0 printing, in order, `pre-revocation GET /article/share-e2e-revoked -> 200` (with a body-fragment record — the confirm is ORIGIN-DIRECT so the edge never warms a live 200), `tools/call unshare_document via POST /mcp -> {"documentId":"00000000-0000-4000-8000-b00000000013","isPublic":false}`, `post-revocation GET /article/share-e2e-revoked -> 404`, and `origin-log baseline for share-e2e-revoked: 2 article line(s)`. Run it a second time — it still exits 0 printing `already unshared (idempotent)`, never an error.   `exercises: PLAT-013`
4. Run `psql "$DATABASE_URL" -tAc "SELECT is_public, (share_token IS NULL) FROM documents WHERE id = '00000000-0000-4000-8000-b00000000013'"` — it prints `f|t`: the row moved from is_public=true to is_public=false via the real platform API and the token is gone from the row (a re-share would mint a NEW `mcp-<uuid>` token — the FINDING-09 behaviour, intended and unchanged by this sprint).   `exercises: PLAT-013`
5. Cold edge, then the withdrawn response contract — this is also the cold-edge-location holdout made real: the FIRST EVER request for this token at this point of presence happens after revocation. Stop the Worker, run `rm -rf packages/web/.wrangler/state`, run `: > packages/platform/.origin-request-log.jsonl`, restart the Worker with `pnpm --filter @holocron/web dev:worker`, then run `curl -sD /tmp/withdrawn-h.txt -o /tmp/withdrawn.html http://127.0.0.1:8788/d/share-e2e-revoked` — `head -1 /tmp/withdrawn-h.txt` prints `HTTP/1.1 404` (a real 404 status, never a 200 carrying 404 content — the edge caches on status), and `grep -i -e '^cache-control:' -e '^cloudflare-cdn-cache-control:' -e '^x-holocron-cache:' /tmp/withdrawn-h.txt` prints exactly `cache-control: public, max-age=60, s-maxage=60`, `cloudflare-cdn-cache-control: max-age=60`, `x-holocron-cache: MISS` — the same 60s posture as a live document, cacheable not bypassed.   `exercises: EDGE-004`
6. The designed withdrawn state, raw. With /tmp/withdrawn.html from the previous step: `grep -c 'no longer shared' /tmp/withdrawn.html` prints at least 1 and `grep -ci 'author' /tmp/withdrawn.html` prints at least 1 (the page states the withdrawal was the author's deliberate act, not a broken link); `python3 -c "import re,html; s=open('/tmp/withdrawn.html').read(); s=re.sub(r'<(script|style)[^>]*>.*?</\\\\1>','',s,flags=re.S); t=html.unescape(re.sub(r'<[^>]+>',' ',s)); print(len(re.sub(r'\\\\s+',' ',t).strip()))"` prints a number greater than 40 (today's copy prints 34); `grep -o '<title>[^<]*</title>' /tmp/withdrawn.html` prints `<title>This document is no longer shared</title>` (today it prints `<title>holocron</title>`); `grep -ci -e 'sign in' -e 'log in' -e 'create account' -e 'stack trace' /tmp/withdrawn.html` prints 0; and `grep -c 'Seeded e2e document' /tmp/withdrawn.html` prints 0 — no document prose or title leaks onto the withdrawn page.   `exercises: DESIGN-009, READ05-001`
7. Being the operator changes nothing: run `curl -s -H 'Cookie: holocron-session=operator-e2e' -D /tmp/withdrawn-op-h.txt -o /tmp/withdrawn-op.html http://127.0.0.1:8788/d/share-e2e-revoked` — `head -1 /tmp/withdrawn-op-h.txt` prints `HTTP/1.1 404`, `grep -ci -e '^set-cookie' -e '^vary' /tmp/withdrawn-op-h.txt` prints 0, and `cmp -s /tmp/withdrawn.html /tmp/withdrawn-op.html && echo IDENTICAL || echo DIFFERS` prints `IDENTICAL` (DECLARED DEVIATION: no real operator session exists until Sprint 07's BetterAuth — an operator-shaped cookie provably cannot change this identity-free response; the cache fill is anonymous and Set-Cookie is stripped at the boundary).   `exercises: READ05-001`
8. THE GATE — twenty repeat visits, then count origin traffic: run `for i in $(seq 1 20); do curl -s -D - -o /dev/null http://127.0.0.1:8788/d/share-e2e-revoked | grep -i '^x-holocron-cache:'; done | sort | uniq -c` — it prints exactly `20 x-holocron-cache: HIT` (zero MISS). Then run `grep -c 'share-e2e-revoked' packages/platform/.origin-request-log.jsonl` — it prints exactly `1`: the single entry is the step-5 MISS fill; the twenty repeat visits produced zero GET /article/ entries of their own. Finally `curl -s -D - -o /dev/null http://127.0.0.1:8788/d/share-e2e-revoked | grep -i '^x-holocron-cache:'` prints `x-holocron-cache: HIT` and the grep -c re-run still prints `1` (this 21st visit also never reached the device).   `exercises: EDGE-004`
9. Never-minted indistinguishability: run `curl -s http://127.0.0.1:8788/d/share-e2e-neverminted | cmp -s - /tmp/withdrawn.html && echo INDISTINGUISHABLE || echo DISTINGUISHABLE` — it prints `INDISTINGUISHABLE` (a token that never existed and a token that was revoked serve byte-identical bodies — enumeration learns nothing), and `grep -c 'share-e2e-neverminted' packages/platform/.origin-request-log.jsonl` prints 0 (the grammar-refused token never reached the origin).   `exercises: READ05-001`
10. Judge the page as a reader. Open `http://127.0.0.1:8788/d/share-e2e-revoked` in a browser (and at phone width via the devtools 390x844 preset) with the OS in Light — you see one calm full-viewport page in the product's own paper/ink typography: the muted share glyph, the statement `This document is no longer shared.` at the reader's title scale, and one muted supporting line naming the author's deliberate withdrawal — reading it, you would say the author withdrew the document, not that the link is broken or the site is down; there is no sign-in control, no account prompt, no error chrome, no bare status code, and the document's own prose appears nowhere. Switch the OS to Dark and reload — the same composition renders on the dark paper with light ink, following the scheme with no flash and no JavaScript.   `exercises: DESIGN-009`
11. Play back the locked core flow: `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page"` against the running Worker — it exits 0 and reports `1 passed`, and its screenshot/body captures land under `.tmp/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/e2e-evidence/`. Before this sprint's tasks land, the identical command exits non-zero naming the absent spec (that captured log is the flow's red_proof).   `exercises: READ05-001`
12. Play back the locked edge flow: `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep "UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach"` against the running Worker — it exits 0 and reports `1 passed` (both cache headers with max-age <= 60 on the 404, at least one HIT, and zero new /article/share-e2e-revoked lines in the origin log across its own warm request plus twenty repeats), with its headers-plus-log-window artifact landing under the same evidence tree; the pre-implementation run fails at the unseeded-fixture precondition before any accounting can run (that log is the red_proof).   `exercises: EDGE-004`
13. Prove the governed policies still bite: run `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --policy .spec/e2e-policy/surface.json --governed` — it prints `surface_ok=true` and exits 0; then `python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` — it prints `coldboot_ok=true` and exits 0.   `exercises: READ05-001, EDGE-004`

#### Tasks

| ID | Title | Agent | Type | Points | Wave | Status |
|----|-------|-------|------|--------|------|--------|
| PLAT-012 | Seed document 19 share-e2e-revoked: a published, ordinary fixture whose revocation is drivable through the real platform API | mastra-implementer | INFRA | 2 | A | ✅ Completed |
| DESIGN-009 | The withdrawn state as a designed reader state: two-tier copy in the product's own typography, a truthful tab title, scheme-following — moving the colour-scheme pin with it | frontend-designer | DESIGN | 2 | A | ✅ Completed |
| PLAT-013 | The real-API revocation driver: revoke-e2e-shared-document.mjs speaking the platform's MCP wire, plus run-scoped HOLO_KEY_MCP plumbing | mcp-implementer | INFRA | 3 | B | ✅ Completed |
| READ05-001 | Sprint-05 lane part 1 — the real-API revocation fixture helper and the withdrawn-page spec (flow: a-withdrawn-link-resolves-to-a-calm-designed-page) | nextjs-implementer | FEATURE | 3 | C | ✅ Completed |
| EDGE-004 | Sprint-05 lane part 2 — the negative-cache proof spec: 404 header pair, HIT on a dead link, exactly zero new origin requests across twenty repeats (flow: the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach) | cloudflare-workers-implementer | FEATURE | 3 | D | ✅ Completed |

**Waves:** A(2: PLAT-012 platform seed ∥ DESIGN-009 web withdrawn state — disjoint write sets) → B(1: PLAT-013) → C(1: READ05-001) → D(1: EDGE-004) — 5 tasks · 13 points · 0 dark

**Dark tasks:** none

#### Load-bearing decisions carried from the promotion merge

- **The caching mechanism is NOT this sprint's work** (all four lenses): sprint-02's proxy already caches 404s with the exact pair and MISS/HIT stamp. EDGE-004 holds `proxy.ts`/`worker/` write access only as the named contingency if its RED run exposes a withdrawn-branch gap (a Vary leak, a missing CDN header on 404) — anything beyond that is an escalation, not silent scope creep.
- **Revocation drives the platform's EXISTING MCP gateway, not a new HTTP route** (merge ruling, 3 of 4 lenses): `frontend-designer` proposed adding `POST /api/documents/:id/unshare` that PRESERVES `share_token` (diverging from the executor's NULLing) so the fixture would be repeatably revocable without re-seeding. NOT adopted — a second revocation grammar is a product-surface decision sprint 12/14 own (with the FINDING-09 token question). The one-shot-fixture consequence is handled honestly: the seed's ON CONFLICT upsert restores `is_public=true` and the token on re-seed, the driver is idempotent, and the specs carry an already-revoked replay path (never `test.skip`).
- **The pre-revocation 200 confirm is ORIGIN-DIRECT** (`mcp-planner` + `cloudflare-workers-planner`): the driver never fetches the token through the Worker before revoking, so no live 200 ever enters the edge cache — the scenario's 60-second bound is satisfied vacuously by construction, and gate step 5's first-ever request at a purged point of presence is the cold-edge-location holdout made real.
- **The withdrawn copy carries a live pin move**: `colour-scheme.spec.ts:365` pins the incumbent sentence, so DESIGN-009 moves the pin with the copy (the 404 + opaque-surface oracles stay); the supporting line's wording must also satisfy `j-cold-forward.spec.ts:501`'s `/withdrawn|no longer available/i` pin, which today's copy fails to match.
- **`HOLO_KEY_MCP` is unset everywhere locally** (verified in root `.env` and gitignored `packages/platform/config/secrets.yaml`) — the gate boots the origin with the key inline (`HOLO_KEY_MCP=e2e-revoke-mcp-key`), and PLAT-013 plumbs a run-scoped value into the e2e harness so the lane runs green inside `pnpm e2e:web`.
- **The four holdout-tier scenarios are covered WITHOUT minting flow ids**: malformed-token and never-existed-vs-revoked indistinguishability inside READ05-001's sweeps; cold-edge-location revocation IS gate step 5; operator-does-not-un-withdraw is gate step 7's byte-identity.
- **T-READ-020's naive-human read stays OFF the gate** per the roadmap's release-gates ruling — gate step 10 is the gate-runner's judgment backed by the machine oracles in steps 6-7 and the spec.
- **DECLARED DEVIATIONS** (sprint-03/04 precedent; `.spec/scenarios/` NOT edited): the scenarios' `https://docs.holocrnlib.com` literal and "3 edge locations" are unobservable at the harness origin (one workerd at `http://127.0.0.1:8788`) until Sprint 06's `PUBLIC_DOCS_ORIGIN` cutover; "a valid operator session cookie" cannot exist until Sprint 07's BetterAuth — the operator run sends an operator-shaped Cookie header and asserts byte-identity, the observable the identity-free surface owns today.
- **Knock-ons declared now**: seed growth retires sprint-04 gate step 1's committed literals (`"documents": 18` / `"seed_version": 17`) — its re-run gate plan regenerates, the PLAT-005 precedent; sprint-07's roadmap gate ("all 17 seeded documents") is stale at 18 and becomes 19 here — correct it at sprint-07's promotion. Numbering: the copy task is DESIGN-009 (next free ordinal; `nextjs-planner`'s DESIGN-011 label renumbered at merge).

#### Dependencies
- Blocks: Sprint 06 · Dependent on: Sprint 01

#### PRD Coverage
`06-uc-read` (UC-READ-05) · `10-technical-requirements/10-routing` · `11-e2e-testing-criteria`

#### Capability Coverage
- **CAP-EDGE-01**: negative caching keeps revocation cheap instead of hammering a sleeping device

---

### Sprint 06: Every share link already in circulation keeps working, now with figures
<a id="sprint-06-cut-the-public-hostname-over"></a>

**Sequence:** 6 · **Timeline:** Phase 2 · **Status:** ✅ Accepted (2026-09-14 — gate verified 27/27) · **Fidelity:** committed
**Proposed by:** `nextjs-planner` · `cloudflare-workers-planner` · `mcp-planner` · `mastra-planner` *(re-stamped at promotion, 2026-09-12)*
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** A share token minted before the rewrite, fetched at `https://docs.holocrnlib.com/d/<token>`, returns that same document rendered by the new Next worker with its figures loaded.
**Entrypoint:** `https://docs.holocrnlib.com/d/<pre-rewrite-token>` opened in a browser with no login, on the real Cloudflare zone.
**Before:** `docs.holocrnlib.com` is served by the `holocron-docs-reader` Worker. It proxies origin HTML, routes only `^/d/<token>$` with no assets subpath, and its markdown path has no image rule — so every figure is dropped today at this hostname.
**Demonstrates:** UC-READ-06

#### Test Steps

Promoted 2026-09-12. The 27 verbatim steps live in the sprint's own `SPRINT.md`
(`tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/SPRINT.md`),
between the `TESTING-GATE-START` / `TESTING-GATE-END` markers, each carrying its `exercises:` trailer.
Step 22 is the sprint gate. Steps 16-20 are halt-closed pre-flight: deploy principal, a figure-bearing
production token, the Access service token being accepted by the policy, the unrouted first deploy with
its secrets, and a full verification on the preview address before any route moves.

#### Tasks

| ID | Title | Agent | Type | Points | Wave | Status |
|----|-------|-------|------|--------|------|--------|
| PLAT-014 | Retoken eight seeded documents into circulating fixtures; figure-bearing share-e2e-legacy | mastra-implementer | MIGRATION | 5 | A | ✅ Completed |
| MCP-004 | Derive the share_document promise from PUBLIC_DOCS_ORIGIN so promise and return cannot drift | mcp-implementer | FEATURE | 3 | A | ✅ Completed |
| EDGE-006 | Provision holocron-web's secrets and vars; prove a first UNROUTED deploy on real Cloudflare edge | cloudflare-workers-implementer | CONFIG | 5 | A | ✅ Completed |
| EDGE-005 | Canonical public origin via the proven workerd accessor; delete the module-scope process.env read | nextjs-implementer | CONFIG | 5 | B | ✅ Completed |
| MCP-005 | Real-wire mint driver, T-READ-024 no-drift proof, throwaway-document live check, targetable revoke | mcp-implementer | INFRA | 8 | B | ✅ Completed |
| PLAT-015 | Pre-cutover circulating-token identity recorder and immutable-baseline comparator | mastra-implementer | INFRA | 3 | B | ✅ Completed |
| READ06-001 | Lane part 1 — twelve circulating links resolve unchanged; minted URL matches the documented shape | nextjs-implementer | FEATURE | 5 | C | ✅ Completed |
| READ06-002 | Lane part 2 — token path yields exactly two outcomes; hostile paths; punctuation variants | nextjs-implementer | FEATURE | 3 | C | ✅ Completed |
| READ06-003 | Revive journeys/j-cold-forward — step 10 really unshares; un-quarantine from the managed harness | nextjs-implementer | INFRA | 5 | D | ✅ Completed |
| EDGE-007 | The real hostname cutover — gated behind green specs, no-gap deploy, rollback preserved on purpose | cloudflare-workers-implementer | CONFIG | 8 | E | ✅ Completed |
| EDGE-008 | Live-zone token-matrix contract sweep post-cutover, plus the reachable-surface security holdout | cloudflare-workers-implementer | INFRA | 3 | F | ✅ Completed |

**Waves:** A(3: PLAT-014 ∥ MCP-004 ∥ EDGE-006) → B(3: EDGE-005 ∥ MCP-005 ∥ PLAT-015) → C(2: READ06-001 ∥ READ06-002) → D(1: READ06-003) → E(1: EDGE-007) → F(1: EDGE-008) — 11 tasks · 49 points · 0 dark

**Dark tasks:** none

> **Amended after expansion (2026-09-12).** Two corrections this table previously contradicted.
> **EDGE-005 moved wave A → B:** `scripts/lib/e2e-web/harness.mjs` is in both PLAT-014's and
> EDGE-005's write sets, which broke wave A's disjoint-write-set claim; EDGE-005 now depends on
> PLAT-014. **Five task types corrected at TRIPWIRE 4:** EDGE-005 → CONFIG, MCP-005 → INFRA,
> PLAT-015 → INFRA, READ06-003 → INFRA, EDGE-008 → INFRA. In this repo `FEATURE` means the task
> owns a locked task-scope flow; sprint 06 has two, owned by READ06-001 and READ06-002. Points and
> the 49-point total are unchanged. Full detail in the sprint's `SPRINT.md` and
> `.tmp/kb-sprint-tasks-plan/sprint-06-.../MERGE-ANALYSIS.md`.

> **Promotion drift, stated plainly:** the provisional sketch was ~4 items / 8–13 pts on the reasoning
> that "the code is already built, the risk is operational." The honest decomposition is 11 tasks / 49 pts
> — roughly 4x. The sketch was wrong about which half is hard: the twelve-token circulating fixture does
> not exist (eight of nineteen seeded documents carry tokens both readers refuse), neither locked
> task-scope flow has a spec, and `journeys/j-cold-forward` — deferred by sprint 05 with
> `outstanding_ucs: ["UC-READ-06"]` — is a first-class deliverable only this sprint can own. The
> operational work the sketch described is 16 of the 49 points.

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

**Sequence:** 7 · **Timeline:** Phase 2 · **Status:** ✅ Accepted (2026-09-15) · **Fidelity:** committed
**Proposed by:** `betterauth-planner` (primary) · `trpc-planner` · `nextjs-planner` · `mastra-planner` · `cloudflare-workers-planner` *(re-stamped at promotion, 2026-09-14 — all five lenses DELIVERED)*
**Milestone:** — · **Branch:** — · **PR:** — *(merged via orchestration; landing commit `5f9f9319f`)*
> Status-Note: Accepted by the operator. Gate verified pass 20/20 on 2026-09-15 — 18 steps substantive locked-flow playback, 2 (17 sign-in-cpu, 19 bootstrap + zone cookie contract) earned by real credentialed execution after the red-hat review (7 agents) struck their unearned pass claims. Earning step 19 exposed a live defect — no `BETTER_AUTH_URL` binding on the Worker, so zone session cookies minted without `Secure` — fixed and deployed (`4a5182cf`), public `/d/` contract re-verified intact. AC-5 revocation oracle landed as a standing lane; `BETTER_AUTH_SECRET` fails closed. See `tasks/sprint-07-…/GATE-RESULTS.md` and `.spec/reviews/red-hat-2026-09-15T2024.md`.

#### Human Testing Gate

**Gate:** An operator signs in at `/sign-in` with the seeded credential and reaches `/library` listing all 19 seeded documents by title.
> Count corrected at promotion (2026-09-14), operator-approved: the original sentence said 17, which is the seed's CATEGORY count — the seed writes 19 documents (`seed-e2e.ts:93,358`; the harness pins `documents: 19`). Every step and spec asserts 19.
**Entrypoint:** The operator web app — `/sign-in` then `/library`, from a clean browser context with no cookies.
**Before (re-validated at promotion, 2026-09-14, all five lenses concur):** There is no auth of any kind: `better-auth` appears in no package.json; `packages/web/app` has no `api/` directory; the sign-in action always returns `backend-unreachable` (`(auth)/actions.ts:6-11`); `searchDocuments()` always returns an empty list (`library/page.tsx:38-43` — production renders EMPTY, not fabricated rows; those live only in Storybook); no session read exists anywhere (`proxy.ts:170-172` matcher is exactly `["/d/:token"]`); no operator credential is seeded anywhere; zero `@trpc/*` deps; the governed e2e policy cannot see a `/sign-in` spec. Verified LIVE on the deployed zone: sprint-06's cutover has landed, so `/chats` and `/library` render 200 UNGATED in production right now — CAP-AUTH-01's named failure mode, live. Unmeasured runtime risk: scrypt at BetterAuth defaults costs ~20-21 ms/hash locally — 2x the Workers Free CPU cap; the account plan is unconfirmable, settled only by a real deployed sign-in under `wrangler tail` (SHELL07-013).
**Demonstrates:** UC-SHELL-01

> **Settled at promotion — the D1 ruling (5-0):** auth tables go in Cloudflare D1; device Postgres is ruled out (no TCP path from the Worker; the tunnel is HTTP-only behind CF Access; Better Auth 1.5 supports D1 first-class). `T-SHELL-001`'s "real BetterAuth against real Postgres" line is STALE — SHELL07-003 corrects the PRD out of band. Consequence owned: `seed:e2e` cannot create the operator (device Postgres only) — SHELL07-005 bootstraps through BetterAuth's real sign-up against real D1. Also settled 2-1: the `web` scope is `/mcp`-only this sprint (least privilege), and the operator surface gets its OWN governed policy file (`operator-shell-surface.json`), not a surface.json extension.

#### Test Steps

Promoted 2026-09-14. The 20 verbatim steps live in the sprint's own `SPRINT.md`
(`tasks/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/SPRINT.md`),
between the `TESTING-GATE-START` / `TESTING-GATE-END` markers, each carrying its `exercises:` trailer.
Step 2 is the sprint gate (the flow-1 spec run). Steps 14-20 are the deployed-zone theatre
(cutover 302s, pinned production token contract, hostile freeze, real edge sign-in CPU,
bootstrap closed, live platform deploy verify).

#### Tasks

| ID | Title | Agent | Type | Points | Wave | Status |
|----|-------|-------|------|--------|------|--------|
| SHELL07-001 | D1 identity store + BetterAuth server mount: wrangler D1 binding, auth tables migration, lib/auth.ts singleton, /api/auth/[...all] handler | betterauth-implementer | INFRA | 5 | A | ✅ Completed |
| SHELL07-002 | Add the `web` scope to the device scoped-key middleware (FR-BFF-13), provision HOLO_KEY_WEB, deploy to the mini, verify live | mastra-implementer | INFRA | 3 | A | ✅ Completed |
| SHELL07-003 | PRD corrections: T-SHELL-001 'real Postgres' → D1, the stale BetterAuth-tables parenthetical in 02-system-components | betterauth-implementer | CHORE | 1 | A | ✅ Completed |
| SHELL07-004 | Session gate in proxy.ts: expand the matcher to the operator routes, validate the signed session cookie with no store read, never touch /d/ | betterauth-implementer | FEATURE | 5 | B | ✅ Completed |
| SHELL07-005 | Operator account bootstrap through the real sign-up entrypoint + harness seeding of the e2e credential | betterauth-implementer | INFRA | 3 | B | ✅ Completed |
| SHELL07-006 | tRPC foundation: initTRPC context resolving the BetterAuth session, protectedProcedure, and NO publicProcedure | trpc-implementer | INFRA | 3 | B | ✅ Completed |
| SHELL07-007 | Real sign-in and sign-out wiring: lib/auth-client.ts, the /sign-in flow with callbackURL round trip, session read in the (app) shell | betterauth-implementer | FEATURE | 5 | C | ✅ Completed |
| SHELL07-008 | documents.list procedure, per-request MCP DeviceClient, and the /api/trpc/[trpc] fetch-adapter mount | trpc-implementer | INFRA | 5 | C | ✅ Completed |
| SHELL07-009 | E2E harness web-key wiring plus the real Worker→device MCP first-contact proof driver | mastra-implementer | INFRA | 3 | C | ✅ Completed |
| SHELL07-010 | Operator client island (provider + httpBatchStreamLink) and /library wired to documents.list | trpc-implementer | INFRA | 8 | D | ✅ Completed |
| SHELL07-011 | Public-cache boundary regression under the expanded operator matcher (CAP-AUTH-02): session-carrying /d/ requests cannot poison or vary the public cache | cloudflare-workers-implementer | INFRA | 3 | D | ✅ Completed |
| SHELL07-012 | Operator-shell e2e governance: operator-shell-surface.json policy validated against both flow specs | nextjs-implementer | CONFIG | 2 | E | ✅ Completed |
| SHELL07-013 | Deployed-zone auth cutover: remote D1 + Worker secrets + one deploy + live verification (302 operator routes, /d/ contract intact, bootstrap closed, real edge sign-in CPU) | cloudflare-workers-implementer | INFRA | 5 | E | ✅ Completed |

**Waves:** A(3: SHELL07-001 ∥ SHELL07-002 ∥ SHELL07-003) → B(3: SHELL07-004 ∥ SHELL07-005 ∥ SHELL07-006) → C(3: SHELL07-007 ∥ SHELL07-008 ∥ SHELL07-009) → D(2: SHELL07-010 ∥ SHELL07-011) → E(2: SHELL07-012 ∥ SHELL07-013) — 13 tasks · 51 points

**Dark tasks:** SHELL07-003 (1 pt — PRD text corrections with no product surface to drive; every runtime claim it governs is proven by SHELL07-001's steps)

> **Promotion drift, stated plainly:** the provisional sketch was ~9 items / 21–34 pts on the
> reasoning that "two systems that do not exist at all… expect this to split at commit time."
> The honest merged decomposition is 13 tasks / 51 pts — ~1.5–2.4x the band, exactly the split
> the caveat predicted. Raw lens output was 23 tasks / ~86 pts before five collisions were
> deduped (web scope ×3, harness wiring ×3, proxy gate ×2, sign-in wiring ×3, surface policy ×3).
> Full ledger: `.tmp/kb-sprint-tasks-plan/sprint-07-…/MERGE-ANALYSIS.md`. AC-2's
> destination-state preservation (Chats draft, Library chips) is deferred by declared deviation;
> AC-1/AC-3/AC-4/AC-5 are asserted.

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

**Sequence:** 8 · **Timeline:** Phase 2 · **Status:** ✅ Accepted (2026-09-16 — gate verified 8/8) · **Fidelity:** committed
**Proposed by:** `trpc-planner` (primary, CAP-BFF-05 owner) · `nextjs-planner` · `mastra-planner` · `frontend-designer` — promoted from provisional by `/kb-sprint-tasks-plan` (all four lenses DELIVERED; 12 raw tasks / 41 pts merged to 6 / 20), authored against the codebase as it is now.
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** With the device platform process stopped and its tunnel closed, an operator opening `/library` sees copy naming the device as not answering instead of the empty-archive copy.
**Entrypoint:** The operator web app at `/library`, signed in, with the device platform genuinely stopped (never by disconnecting the host from the network).
**Before (re-validated at promotion, observed 2026-09-15, all four lenses concur):** The roadmap's original `before` was HALF-STALE — SHELL07-010 already wires `/library`'s failure path to the asleep surface (`page.tsx:50-61` renders `LibraryScreen deviceStatus="asleep"` when the prefetch didn't succeed; `LibraryScreen.tsx:98-100` mounts `DeviceUnreachableBanner`; lines 121-126 suppress empty-archive copy while asleep). Genuinely RED: (1) `retryLibrary`/`retryDevice` are no-op stubs — Retry re-issues nothing (AC-3 impossible); (2) `/chats` stubs `deviceStatus:"online"` so the chats banner can never mount; (3) every device failure collapses into one opaque `INTERNAL_SERVER_ERROR` with no cause (`server/device/mcp.ts:60-62`) — TIMEOUT vs DEVICE_UNREACHABLE indistinguishable (CAP-BFF-05 hop 3 fails), and the asleep render waits out the full 10s list budget because no short probe exists; (4) no `device.status` procedure (the router mounts `documents` only); (5) a genuinely empty archive is UNRUNNABLE — the seed CLI has only `--reset`/`--json` and the harness hard-gates `documents:19` at both gates, so AC-4's two-run comparison cannot even boot; (6) `operator-shell-surface.json`'s product targets name only sign-in-form and library-row — no governed target exists for the unreachable/empty renders. Verified live: the deployed tunnel answers unauthenticated `GET https://origin-docs.holocrnlib.com/health` with `403 text/html` (Cloudflare Access) — the real auth_failed transport input.
**Demonstrates:** UC-SHELL-02

#### Test Steps

Promoted 2026-09-15. The 8 verbatim steps live in the sprint's own `SPRINT.md`
(`tasks/sprint-08-an-unreachable-device-is-named-not-rendered-as-an-empty-archive/SPRINT.md`),
between the `TESTING-GATE-START` / `TESTING-GATE-END` markers, each carrying its `exercises:` trailer.
Step 6 is the sprint gate (the flow-1 spec run). Steps 4–5 are the empty-vs-unreachable two-run
comparison; step 8 is the gate sentence read by human eyes.

#### Tasks

| ID | Title | Agent | Type | Points | Wave | Status |
|----|-------|-------|------|--------|------|--------|
| PLAT08-001 | seed:e2e grows a real --no-documents mode: 0 documents, 0 document_assets, everything else per v19 | mastra-implementer | INFRA | 2 | A | ✅ Completed |
| SHELL08-001 | device.status procedure with a 3s probe and a classified device-failure taxonomy | trpc-implementer | INFRA | 3 | A | ✅ Completed |
| DESIGN08-001 | The device-state render contract: a two-state failure matrix (asleep / unauthorized), two-tier copy from one source, and the governed testid contract | frontend-designer | DESIGN | 5 | A | ✅ Completed |
| SHELL08-002 | Probe-first /library and honest /chats device status, real in-place retry, distinct auth_failed render | nextjs-implementer | INFRA | 3 | B | ✅ Completed |
| SHELL08-003 | Harness modes for the two run-worlds: E2E_SEED_MODE=empty and --no-playwright hold | nextjs-implementer | INFRA | 2 | B | ✅ Completed |
| SHELL08-004 | Sprint-08 gate lane: two browser flow specs, gated collection, surface-policy amendment, evidence + RED | nextjs-implementer | FEATURE | 5 | C | ✅ Completed |

**Waves:** A(3: PLAT08-001 ∥ SHELL08-001 ∥ DESIGN08-001 — disjoint: platform ∥ server ∥ components) → B(2: SHELL08-002 ∥ SHELL08-003 — app pages ∥ harness scripts) → C(1: SHELL08-004) — 6 tasks · 20 points · 0 dark

**Dark tasks:** none (DESIGN08-001's `unauthorized` sub-render is dark-justified WITHIN the task — holdout-tier with no gated flow; Storybook-story verified, and the procedure-level auth_failed classification IS gate-exercised by the bff-005 lane)

> **Promotion drift, stated plainly:** the provisional sketch was ~4 items / 8–13 pts on the reasoning that "the components are already built." The honest merged decomposition is 6 tasks / 20 pts — ~1.5–2.5x the band. The sketch undercounted three contract-forced things: the single-collapse `INTERNAL_SERVER_ERROR` refactor (without it, "asleep" is indistinguishable from "the query broke" — the sprint's actual subject), the unrunnable empty-archive world (seed lever + two harness modes are load-bearing, not garnish), and the ungoverned oracles (policy amendment folded into the lane task). Raw lens output was 12 tasks / ~41 pts before six collisions were deduped (device.status ×2, page wiring ×3, seed flag ×3, unreachable mechanism ×3, testid literals ×2, auth-failed render ×2). Full ledger: `.tmp/kb-sprint-tasks-plan/sprint-08-…/MERGE-ANALYSIS.md`.

> **Task types corrected at flow-closure validation (sprint-06 precedent):** SHELL08-001 and SHELL08-002 re-typed FEATURE→INFRA — in this repo FEATURE means the task owns a locked task-scope flow, and both sprint-08 flows are SHELL08-004's. Planner-set TDD modes are preserved (SHELL08-001 stays red_first).

> **FINDING-08 — resolved at promotion, no platform work:** `/health`'s body already distinguishes process-down (no HTTP answer at all) from process-up-fleet-not-started (200 + `status:'degraded'` + `failing_dependency:'fleet'`); the entire ok/degraded/unreachable/auth_failed mapping is BFF-side in SHELL08-001. `T-SHELL-010` (real machine sleep) stays a RELEASE gate.

#### Next Sprint Tasks

Generated by `/kb-sprint-tasks-plan` on 2026-09-15T19:55:00Z

- TASK-PLAT08-001.md
- TASK-SHELL08-001.md
- TASK-DESIGN08-001.md
- TASK-SHELL08-002.md
- TASK-SHELL08-003.md
- TASK-SHELL08-004.md

#### Dependencies
- Blocks: — · Dependent on: Sprint 07

#### PRD Coverage
`08-uc-shell` (UC-SHELL-02) · `10-technical-requirements/04-api-design`

#### Capability Coverage
- **CAP-BFF-05**: when the device is asleep the app says so instead of looking empty; empty-array-on-failure forbidden

---

### Sprint 09: Hybrid search answers a remembered fragment
<a id="sprint-09-find-a-document-from-a-half-remembered-phrase"></a>

**Sequence:** 9 · **Timeline:** Phase 2 · **Status:** ✅ Accepted (2026-09-17 — gate verified 10/10) · **Fidelity:** committed
**Proposed by:** `trpc-planner` (CAP-BFF-04 owner, canonical shapes) · `nextjs-planner` (vertical structure, /library wiring) · `mastra-planner` (device contracts, category + private-cluster rulings) · `mcp-planner` (consolidation base, MCP seam corrections) — re-stamped at promotion 2026-09-16, all four lenses DELIVERED; 3 fusion rounds (filters-in-scope, stdio contract A, harness placement, 001 sizing tiebreak); proposals + rulings staged at `.tmp/kb-sprint-tasks-plan/sprint-09-…/`
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** An operator typing an eleven-word sentence copied verbatim out of seeded document 7 sees that document as the first result row in the Library.
**Entrypoint:** The operator web app at `/library`, typing into the search input, signed in with the device awake.
**Before (re-validated at promotion, observed 2026-09-16, all four lenses concur):** Verified 2026-09-16. BFF: packages/web/server/device/mcp.ts exports only fetchDocumentList (one per-request StreamableHTTPClientTransport, real initialize + list_documents tools/call, close-in-finally, classifyDeviceFailure at :72-104, timeout living in the custom fetch wrapper because the SDK overwrites requestInit.signal) and packages/web/server/trpc/routers/documents.ts:19-33 registers only `list` — no documents.search, no fetchDocumentSearch. Device MCP surface: hybrid_search registered at packages/platform/src/tools/registry.ts:176-181 with human-gate aliases `search` AND `search_knowledge_base` both resolving to it (registry.ts:57,61); its input schema is {query: z.string().min(1) — NO max cap — limit optional} (packages/platform/src/tools/schemas/search.ts:18-21) and SearchResultItemSchema carries only {_id, title?, score?, content?} (packages/platform/src/tools/schemas/common.ts:42-47); the executor handler strips rrf's richer row to exactly those four fields and hardcodes searchMethod:'hybrid' (packages/platform/src/mcp/executor.ts:1451-1465) — a value the production tool audit pins under strictOutputParse (packages/platform/tests/integration/mcp-production-tool-audit.test.ts:643,651), which fails any executor field not declared in the schema. The real RRF fusion (packages/platform/src/search/rrf.ts:75-201) searches ONLY passages, aggregates source-first (PARTITION BY COALESCE(source_id, document_id, passage_id), rrf.ts:159-166) with _id preferring the SOURCE id (rrf.ts:170), already produces document_id/passage_id/rrf_score (rrf.ts:183-194) that the executor drops, and embeds the query through the fleet at query time (rrf.ts:90; RoleUnavailableError fail-closed, packages/platform/src/inference/embed.ts:85,117). Other live consumers verified: the packages/mcp stdio server sends {query, limit, category} with category silently STRIPPED by the device schema today (packages/mcp/src/tools/hybrid-search.ts:6-21); the fulcrum dev-revenue mission and cutover soak-fence probe call {query, limit} (packages/platform/src/fulcrum/missions/dev-revenue.ts:67, packages/platform/src/cutover/soak-fence.ts:2261-2271); the mobile app does NOT call hybrid_search at all (client-side Zero search, packages/mobile/app/articles.tsx:104). Seed: 19 documents, zero passages, zero embeddings (packages/platform/src/db/seed-e2e.ts runs no writeDocumentCorpus; --no-documents at packages/platform/src/cli/holo.ts:1305-1307 is the mode precedent) and E2E_DOCUMENT_CATEGORIES (seed-e2e.ts:107-125) contains no 'transcript' or 'digest'. The gate sentence's eleven-word sentence is committed exactly once in document 18's body fixture (packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md, anchored by packages/platform/src/cli/__tests__/seed-e2e.test.ts:891) — document 18 is 'Edge Inference Cost Curves', category research; document 7 is the share-e2e-legacy three-figures fixture (seed-e2e.ts:838-845), so the gate sentence's 'document 7' is a nomenclature drift recorded in promotion_notes. Harness threads E2E_SEED_MODE full|empty only (scripts/lib/e2e-web/harness.mjs:273) and gates the seed report against expectedSeed (harness.mjs:815). UI: /library ignores q (packages/web/app/(app)/library/page.tsx declares no searchParams) and LibraryData hardcodes kind 'research' behind a ponytail note (packages/web/components/library/LibraryData.tsx). The direct-call helper both parity proofs lean on lives at packages/web/scripts/lib/platform-mcp-call.mjs — NOT scripts/lib/platform-mcp-call.mjs, which does not exist. The origin request log records only article|asset kinds (packages/platform/src/http/origin-request-log.ts:72), so it can never corroborate /mcp call counts. Typing the gate sentence today changes the URL and nothing else.
**Demonstrates:** UC-LIB-01

#### Test Steps

Promoted 2026-09-16. The 10 verbatim steps live in the sprint's own `SPRINT.md`
(`tasks/sprint-09-hybrid-search-answers-a-remembered-fragment/SPRINT.md`),
between the `TESTING-GATE-START` / `TESTING-GATE-END` markers, each carrying its `exercises:` trailer.
Both locked flows replay them: `UC-LIB-01/a-half-remembered-fragment-finds-the-document` (gate steps 1–6, 9–10) and
`UC-LIB-01/an-exact-phrase-typed-verbatim-ranks-first` (gate steps 1–2, 7–8, 10); flow closure verified
(`flow_coverage_check`: prd_flows=2, bound 10/10, deferred journeys 2).

#### Tasks

| ID | Title | Agent | Points | Wave | Status |
|----|-------|-------|--------|------|--------|
| LIB09-001 | FR-BFF-11 device extension: hybrid_search gains scope:'documents' with Library-row output fields, a 512-char query cap, and zero default-scope behavior change | mastra-implementer | 8 | A | ✅ Completed |
| LIB09-002 | Search-corpus e2e world: seed --search-corpus writes 200 documents with real fleet-embedded passages, and the harness threads E2E_SEED_MODE=search | mastra-implementer | 8 | B | ✅ Completed |
| LIB09-003 | BFF documents.search over the device hybrid_search: per-request MCP client, verbatim order, classified failures, and the T-LIB-018 five-query parity lane | trpc-implementer | 5 | C | ✅ Completed |
| LIB09-004 | Wire /library search: URL-driven q, submit-on-Enter, documents.search rows with real snippet, kind chip, and share pip | nextjs-implementer | 5 | D | ✅ Completed |
| LIB09-005 | Sprint-09 gate lane: the two locked flow specs with the T-LIB-018 parity block, gated collection, surface-policy amendment, and sealed RED proofs | nextjs-implementer | 8 | E | ✅ Completed |

**Waves:** A(1) → B(1) → C(1) → D(1) → E(1) — 5 tasks · 34 points · 0 dark

> **Promotion weight, stated plainly:** the sketch said ~4 items / 8–13 pts; the committed decomposition is 5 tasks / 34 pts. All four lenses breached independently for the same reason — the search WORLD does not exist (rrfHybridSearch reads only the passages table, the seed writes zero passages/embeddings, query embedding is fleet-only), so the 200-document corpus with real fleet embeddings is a BUILD, not wiring. **Filters settled IN SCOPE both ends** (CAP-BFF-04 hop 1, FR-BFF-11 read literally, sprint-10's "predicates on procedures that exist by this point"), hardened by mastra's clause: non-empty `filters` without `scope:'documents'` rejects with a named validation error — never a silent strip; the stdio consumer's top-level `category` stays stripped as today (design A). LIB09-001 = 8 pts by declared tiebreak after a double concession (both rationales in its sizing note). Five declared deviations live in the SPRINT.md: the `--search-corpus` seed mode (default 19-doc world byte-pinned), the inference fleet as e2e infrastructure, the gate's "document 7" drift (sentence lives exactly once in document 18; the artifact records `source_document_id`), private Postgres clusters only, and stdio `category` activation deferred-and-loud.

#### Next Sprint Tasks

Generated by /kb-sprint-tasks-plan on 2026-09-16

- TASK-LIB09-001-fr-bff-11-device-extension-hybridsearch-gains-scopedocum.md
- TASK-LIB09-002-search-corpus-e2e-world-seed---search-corpus-writes-200-doc.md
- TASK-LIB09-003-bff-documentssearch-over-the-device-hybridsearch-per-requ.md
- TASK-LIB09-004-wire-library-search-url-driven-q-submit-on-enter-documen.md
- TASK-LIB09-005-sprint-09-gate-lane-the-two-locked-flow-specs-with-the-t-li.md

#### Dependencies
- Blocks: Sprint 10 · Dependent on: Sprint 07

#### PRD Coverage
`05-uc-lib` (UC-LIB-01) · `10-technical-requirements/04-api-design` · `03-data-schema`

#### Capability Coverage
- **CAP-BFF-04**: search a remembered fragment and see type and share state on the row — hops 1–2 this sprint (`documents.search` → MCP `hybrid_search` with filters; rows render kind chip + share pip from device fields); the toggle/shareUrl hops stay with the share-owning sprint

---

### Sprint 10: Filter chips cut the archive down to the row he wants
<a id="sprint-10-narrow-the-archive-with-filter-chips"></a>

**Sequence:** 10 · **Timeline:** Phase 2 · **Status:** ✅ Accepted (2026-09-18 — gate verified 36/36) · **Fidelity:** committed
**Proposed by:** `mcp-planner` (consolidation base, seam validation, search-leg + world rulings) · `mastra-planner` (device predicates, facet world) · `nextjs-planner` (/library wiring, gate lanes) · `trpc-planner` (BFF seam) · `frontend-designer` (count/empty-state copy, chip wrap, zero-state steps) — promoted from provisional by `/kb-sprint-tasks-plan` 2026-09-16 (all five lenses DELIVERED; 2 fusion rounds; proposals + rulings staged at `.tmp/kb-sprint-tasks-plan/sprint-10-…/`), authored against the codebase as it is now.
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** An operator applying the deep-research category chip narrows the Library from 17 rows to exactly the set Postgres reports for that category, a non-zero count.
**Entrypoint:** The operator web app at `/library`, clicking a filter chip, signed in with the device awake.
**Before (re-validated at promotion, observed 2026-09-16, all five lenses concur the gate is RED):** Observed 2026-09-16 at HEAD 80c075ea2 and re-proven live by mcp-planner through the real gateway (handleMcpRequest behind the MCP SDK 1.30.0 Streamable HTTP client) on sprint 09's private search database holocron_test_s09_lib09_002 (read-only). The roadmap's wording is stale: documents.list (sprint 07) and documents.search with a filters object (sprint 09) both exist. Its conclusion still holds: pressing a chip changes the URL, not what is queried. (1) DEVICE, live: hybrid_search {scope:'documents', filters:{isPublic:false}} returned 20 rows, all of them public. filters {researchType:'deep'} returned 20 rows in a world with no research types. filters {tag:'x'} succeeded. list_documents {limit:50, filters:{category:'digest'}} returned the unfiltered 50-row page with no error. The cause: the SDK hands the handler the Zod-parsed object (node_modules/@modelcontextprotocol/sdk/dist/esm/server/mcp.js:125,174-180; packages/platform/src/mcp/gateway.ts:17-29). hybridSearchFiltersSchema is a non-strict {category, status} (packages/platform/src/tools/schemas/search.ts:35-38), and listDocumentsInputSchema is {limit, cursor} (packages/platform/src/tools/schemas/documents.ts:73-76). list_documents runs SELECT … ORDER BY created_at DESC, id DESC LIMIT n+1 with no WHERE, no count, no category or research_type, and nextCursor null (packages/platform/src/mcp/executor.ts:1686-1695). rrfHybridDocumentSearch cuts both candidate legs to LIMIT candidateLimit before applying category/status (packages/platform/src/search/rrf.ts:305,325,364-365), and its totalResults is the number of rows returned (rrf.ts:394). (2) BFF: documents.list takes {limit, cursor} only (packages/web/server/trpc/routers/documents.ts:27-39), and fetchDocumentList forwards only those (packages/web/server/device/mcp.ts:328-334). Any device isError becomes BAD_GATEWAY (mcp.ts:340,403). (3) UI: /library reads only q (packages/web/app/(app)/library/page.tsx:50-53) and prefetches the constant {limit: 50} (packages/web/lib/trpc/client.ts:22). Chips write category/type/status/share into the URL (packages/web/components/screens/LibraryScreen.tsx:36,75-80). Chip options come from the 50 loaded rows and cover only Status and Share state (packages/web/components/library/LibraryData.tsx:54-83), and the search island passes facets=[] (LibraryData.tsx:174). The count renders only while q is set (LibraryScreen.tsx:112-114). Clear filters keeps q (LibraryScreen.tsx:82-86). (4) WORLD, measured read-only: 200 documents, all 200 public, 19 categories (research 104, digest 43, transcript 36), 1 status, and 0 research types. Category deep-research is document 2 only, titled 'E2E Document 2 (deep-research)'. 48 of the 220 passages, in 39 documents, match 'latency'. The gate is RED: /library has no Category chip to click, and /library?category=deep-research renders the same unfiltered rows with no count.
**Demonstrates:** UC-LIB-02

#### Test Steps

Promoted 2026-09-16. The 36 verbatim steps live in the sprint's own `SPRINT.md`
(`tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/SPRINT.md`),
between the `TESTING-GATE-START` / `TESTING-GATE-END` markers, each carrying its `exercises:` trailer.
Both locked flows replay them: `UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query` (gate steps 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 23, 24, 25, 26, 27, 28, 33, 34) and
`UC-LIB-02/everything-clears-in-one-action` (gate steps 1, 2, 3, 15, 20, 21, 22, 29, 30, 31, 32, 35, 36); flow closure verified
(`flow_coverage_check`: prd_flows=2, bound 36/36, deferred journeys 1).

#### Tasks

| ID | Title | Agent | Type | Points | Wave | Status |
|----|-------|-------|------|--------|------|--------|
| PLAT10-001 | Search-corpus e2e world gains a deterministic facet overlay: research types, three statuses, and 7 authored public documents inside the chip chain | mastra-implementer | INFRA | 3 | A | ✅ Completed |
| LIB10-001 | Device list_documents accepts strict nested chip filters as SQL predicates and returns a filtered totalCount, each row's category and researchType, and archive-wide facets | mastra-implementer | INFRA | 5 | A | ✅ Completed |
| LIB10-002 | Device hybrid_search scope:'documents' applies researchType and isPublic, refuses unknown filter keys, pre-filters both candidate legs, keeps totalResults as the returned-row count, and carries the facets | mastra-implementer | INFRA | 5 | B | ✅ Completed |
| LIB10-003 | MCP surface contract lane: the changed list_documents and hybrid_search stay correct for every non-web consumer (tools/list-validating clients, the packages/mcp stdio server, the chat aliases, and the soak-fence oracle) | mcp-implementer | INFRA | 3 | C | ✅ Completed |
| LIB10-004 | BFF documents.list forwards strict chip filters and returns totalCount and facets; documents.search returns facets; both reject unknown filter keys before any device hop | trpc-implementer | INFRA | 5 | C | ✅ Completed |
| LIB10-005 | Wire /library chips to server-side filters: URL chip params become documents.list/search filters, server facets render all four single-select chip groups, a shown-of-total count renders in every online state, and Clear filters drops every chip and the query in one action | nextjs-implementer | INFRA | 5 | D | ✅ Completed |
| LIB10-006 | Sprint-10 gate lane, flow 1: chips narrow the 200-document archive (deep-research gate leg, 104 → 68 → 35), combine with `latency` (20), and Shared equals Postgres (7), with gated collection, the surface-policy amendment, and a sealed RED proof | nextjs-implementer | FEATURE | 8 | E | ✅ Completed |
| LIB10-007 | Sprint-10 gate lane, flow 2: four chips plus `latency` clear in exactly one click to the bare /library URL with `50 of 200 documents` restored, with screenshot evidence and a sealed RED proof | nextjs-implementer | FEATURE | 3 | F | ✅ Completed |

**Waves:** A(2: PLAT10-001 ∥ LIB10-001) → B(1: LIB10-002) → C(2: LIB10-003 ∥ LIB10-004) → D(1: LIB10-005) → E(1: LIB10-006) → F(1: LIB10-007) — 8 tasks · 37 points · 0 dark

**Dark tasks:** none

> **Promotion weight, stated plainly:** the sketch said ~4 items / 5–8 pts; the committed decomposition is 8 tasks / 37 pts (~4.6x the band's top; the five lenses independently landed at 31–37). The sketch assumed "predicates on procedures that exist by this point". On the device they did not: `list_documents` had no filter, count or category; `hybrid_search` silently stripped `researchType` and `isPublic` (live-reproduced: a Shared chip combined with a query returns private documents — a landed sprint-09 defect LIB10-002 fixes) and filtered only after the candidate cap; the seeded world had no research types, one status and 200 public rows; and `/library` read no chip parameter. Rulings settled across 2 fusion rounds: the facet world is mastra-planner's overlay on `--search-corpus` (research 104 → deep 68 → published 35 → `latency` 20 → Shared 7; 26 public / 174 private); both search legs are pre-filtered and `totalResults` keeps meaning "rows returned"; the proposed DESIGN10-001 is folded into LIB10-005 with frontend-designer co-signing review; count copy is `1 document` / `35 documents` / `50 of 200 documents`. Declared deviations (gate sentence unchanged — its "17 rows" is drift; the deep-research category chip narrows to exactly Postgres's 1 row; scenario literals `infrastructure`/`deep-research` type/`complete`/7-public-world-wide are rebound to the real vocabulary) live in the SPRINT.md.

#### Next Sprint Tasks

Generated by /kb-sprint-tasks-plan on 2026-09-16 (published by `sprint_handoff.py publish-initial` in c83521f31)

- TASK-PLAT10-001.md
- TASK-LIB10-001.md
- TASK-LIB10-002.md
- TASK-LIB10-003.md
- TASK-LIB10-004.md
- TASK-LIB10-005.md
- TASK-LIB10-006.md
- TASK-LIB10-007.md

#### Dependencies
- Blocks: — · Dependent on: Sprint 09

#### PRD Coverage
`05-uc-lib` (UC-LIB-02) · `10-technical-requirements/04-api-design` · `10-technical-requirements/09-capability-chains` · `10-technical-requirements/10-routing`

#### Capability Coverage
- **CAP-BFF-04**: filters combine with the query, server-side

---

### Sprint 11: The operator's reading column is the stranger's page
<a id="sprint-11-read-a-document-in-the-calm-column"></a>

**Sequence:** 11 · **Timeline:** Phase 2 · **Status:** ✅ Accepted (2026-09-22 — gate verified 61/61) · **Fidelity:** committed
**Proposed by:** `nextjs-planner` (implementation planner; fused base author) · `mcp-planner` (structural base: MCP surface, LIB11-007, deploy placement) · `mastra-planner` (device route, seed ruling) · `trpc-planner` (documents.byId) · `betterauth-planner` (session boundary, first-contact wording) · `cloudflare-workers-planner` (deploy shape, live-zone evidence) · `frontend-designer` (chrome-vs-column, copy, measurement fixture) — promoted from provisional by `/kb-sprint-tasks-plan` 2026-09-18 (all seven lenses DELIVERED; 1 fusion round; ratification round skipped by operator decision; proposals staged at `.tmp/kb-sprint-tasks-plan/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/`), authored against the codebase as it is now.
**Milestone:** — · **Branch:** — · **PR:** —

> Status-Note: Accepted on gate run 20260922T225920Z. `gate-verification.json` recomputed 61/61 pass at head 18089ea1e. An earlier run the same day was 60/61: step 59 failed because later deploys had moved the zone's newest Worker version. Steps 58 and 59 were amended to that durable claim before this pass. See `tasks/sprint-11-…/GATE-RESULTS.md`.

#### Human Testing Gate

**Gate:** The operator opens seeded document 1 at `/library/[documentId]` and counts the same five figures he sees at that document's public `/d/<token>` URL, at the same column width.
**Entrypoint:** The operator web app at `/library/[documentId]` at 1440px, signed in, alongside a second tab on the real public URL.
**Before (re-validated at promotion, observed 2026-09-18, all seven lenses concur the gate is RED):** Observed 2026-09-18 at HEAD 6163fd2bc (sprint 10 landed; its gate passed 36/36), against a held e2e stack (workerd 127.0.0.1:8788, device origin 127.0.0.1:14112) after a real sign-in as operator@holocron.local (POST /api/auth/sign-in/email → 200), and against production. The gate is RED on every leg. (1) READING COLUMN: GET /library/00000000-0000-4000-8000-b0000000000c (document 12, the five-figure `Edge Inference Cost Curves`), /library/…b00000000012 (document 18) and /library/…b00000000001 (document 1) each answer 200 with `This document could not be found.` and no .typeset and no <figure>: getDocument() is a TODO(data-wiring) stub returning null (app/(app)/library/[documentId]/page.tsx:4-17), so the page always renders <DocumentScreen found={false} /> (page.tsx:26). Meanwhile /d/share-e2e-figures renders 5 figures (3 via /d/share-e2e-figures/assets/<id>, 2 via the origin's absolute asset URL) and `2 min · 328 words`; /d/share-e2e-long renders 14 h2 ids including latency-under-batch-load and `25 min · 4,925 words`. (2) BFF: the documents router has only list and search (server/trpc/routers/documents.ts:44-77); server/device/mcp.ts calls only list_documents and hybrid_search, each with its own connect/callTool/close block; the /api/trpc mount sets no Cache-Control. There is no documents.byId. (3) DEVICE READ: get_document (packages/platform/src/mcp/executor.ts:1672-1695), called live, returns {documentId, title, content, status, isPublic, shareToken, date, createdAt} plus data_plane/source, with no category, researchType, publishedAt, updatedAt or shareUrl, and passes a NULL is_public through as null. An unknown or malformed id returns content [{type:'text',text:'null'}] with no structuredContent (gateway.ts, records only). (4) ASSET PATH: no authed asset route exists. A signed-in GET /library/<doc12>/assets/00000000-0000-737e-9d49-1dffb4c2ef28 is 404; cookie-less it is 302 to /sign-in?callbackURL=… (proxy.ts presence gate); with a forged session_token it is a 307 from the (app) layout; cookie-less with `x-holocron-inner-render: 1` it is `404` with a 13,707-byte page, because that header makes proxy.ts skip its gate (proxy.ts:218, :240). On the device, the web key's GET /api/documents/<doc12>/assets/<fid> is 403 `scope 'web' is not allowed` (scoped-key.ts:90-93); figure bytes are reachable only through a share token (hono-app.ts:246-284), so a private document's figures have no path at all. (5) PAGE BOUNDARY: GET /library/<doc12> with no cookie and `x-holocron-inner-render: 1` answers 200 with the not-found stub, so an invalid session can tell a live route from a redirect; a forged cookie is a 307 to /sign-in. (6) LAYOUT: DocumentScreen wraps DocumentBody in a max-width block (components/screens/DocumentScreen.tsx:72-75), not the .reading-column named-track grid the public page uses (tokens.css:458-491 scopes it to `.reading-column` 'until its own screen task adopts the grid'). The screen renders no title, mounts ShareControl bound to toggleDocumentShare, a TODO no-op server action (app/(app)/library/[documentId]/actions.ts:3-6), and floats AskAboutThis inside the measure with a /chats?quote= hand-off no page reads. HeadingAnchor is a zero-JS <a href="#id"> (HeadingAnchor.tsx:66-75), so nothing writes the clipboard. No LibraryRow links to /library/[documentId] (LibraryRow.tsx:65-138): document ids appear only in data-document-id attributes. (7) SEED: `Edge Inference Cost Curves` titles both document 12 (share-e2e-figures: 5 image nodes, 3 document_assets rows, 328 words, category ai-roi) and document 18 (share-e2e-long: 4,925 words, 14 `## ` headings, 0 figures, one citations row, source_url https://example.com/e2e-long-form-edge-inference-cost-curves, linked as a plain inline link) (db/seed-e2e.ts:247, :335-349). No seeded document carries a GFM footnote; https://arxiv.org/abs/2403.01234 appears nowhere; document 1 is `E2E Document 1 (research)`, a one-line frozen cutover comparator with 0 figures. (8) PRODUCTION WORKER: holocron-web on https://docs.holocrnlib.com last took a code deploy at version 4a5182cf on 2026-09-16 (cloudflare-workers-planner, verified live 2026-09-18). Sprints 08-10 are on main but were never deployed; no CI job runs wrangler deploy. (9) PRODUCTION DEVICE HOP: the Worker's ORIGIN_BASE_URL is https://origin-docs.holocrnlib.com, fronted by a Cloudflare Access application with a service-token-only policy; /mcp and /health without the Access pair answer 403 text/html (mcp-planner probe 2026-09-18). device.status (server/device/status.ts:75) and the public reader (lib/public-reader/origin.ts:62-67) attach the pair through getOriginAccessHeaders (lib/env.server.ts:72-80), but the MCP hop uses getDeviceMcpHeaders, which sets only the bearer (env.server.ts:92-98). So in production the Library list, and any byId built on the same hop, cannot reach the device, while every local lane is green because the local origin has no Access front.
**Demonstrates:** UC-LIB-03

> `T-LIB-019` (the operator's own side-by-side check) is a RELEASE gate. This sprint's gate uses the automated cross-surface parity assertion instead, so it can actually go green, and ends with a first-contact step on the operator's own Mac.

**Operator decisions (2026-09-18):** (1) ship this sprint to production and end the gate with a first-contact step on his own Mac — this adds PLAT11-003 and EDGE11-001, which also ship the never-deployed sprints 08-10, and LIB11-007; (2) skip the ratification round; (3) declare the cross-family suites in AGENTS.md (commit f77ed7469): design tasks are reviewed by `nextjs-reviewer`, and LIB11-002 is `betterauth-planner` / `nextjs-implementer` / `betterauth-reviewer`.

#### Test Steps

Promoted 2026-09-18. The 61 verbatim steps live in the sprint's own `SPRINT.md`
(`tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/SPRINT.md`),
between the `TESTING-GATE-START` / `TESTING-GATE-END` markers, each carrying its `exercises:` trailer; step 61 is the
unbound first-contact step. Both locked flows replay their steps: `UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str` (gate steps 1, 2, 3, 4, 5, 20, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35) and
`UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view` (gate steps 1, 2, 3, 4, 5, 6, 36, 37, 38, 39, 40, 41, 42, 43, 44); flow closure verified
(`flow_coverage_check`: prd_flows=2, 61 gate steps, 26 bound, first contact ok, deferred journeys 2).

#### Tasks

| ID | Title | Agent | Type | Points | Wave | Status |
|----|-------|-------|------|--------|------|--------|
| PLAT11-001 | Device get_document returns category, researchType, publishedAt, updatedAt and the device-built shareUrl, never a null isPublic, and keeps not-found a bare null with no output schema advertised | mcp-implementer | INFRA | 3 | A | ✅ Completed |
| PLAT11-002 | Device serves a document's figure bytes by document id to the web scope: GET /api/documents/:documentId/assets/:fileObjectId, authorized by the document_assets join (never share_token or is_public), no-store, with the web key still barred from every other /api path | mastra-implementer | INFRA | 3 | A | ✅ Completed |
| LIB11-007 | BFF device hop: one callDeviceTool carries every tools/call, and every Worker-to-device MCP request carries the Cloudflare Access pair beside the web key | mcp-implementer | INFRA | 3 | A | ✅ Completed |
| DESIGN11-001 | DocumentScreen is the stranger's page plus nothing inside the measure: the public reading-column composition with the title, and three states (document, not-found, device-unreachable); ShareControl and AskAboutThis unmounted | frontend-designer | DESIGN | 5 | A | ✅ Completed |
| DESIGN11-002 | Reading-measure evidence fixture: one in-page collector that measures the chrome-vs-column rule identically on the operator column and the public page, proven on the public pages first | frontend-designer | DESIGN | 3 | A | ✅ Completed |
| DESIGN11-003 | Library rows open their document: the row title links to /library/[documentId] | frontend-designer | DESIGN | 2 | A | ✅ Completed |
| PLAT11-003 | Ship the device to production first: deploy the sprint's merge SHA to the holocron host through the release-archive pipeline, pure-forward (which also ships sprints 08-10's device changes), verified live | mastra-implementer | INFRA | 3 | B | ✅ Completed |
| LIB11-001 | BFF documents.byId: strict uuid input before any device hop, one get_document call through callDeviceTool, the device's exact bare null to NOT_FOUND, device failures to the sprint-08 taxonomy (never NOT_FOUND, never UNAUTHORIZED), and Cache-Control: private, no-store on every /api/trpc response | trpc-implementer | INFRA | 5 | B | ✅ Completed |
| LIB11-002 | Authed asset route /library/[documentId]/assets/[id]: the handler is the session boundary (createContext first; 401 for an absent, forged, proxy-bypassed or revoked session with zero device requests), then streams the device's bytes for any archive document, private and no-store, with nosniff and a sandbox CSP | nextjs-implementer | INFRA | 5 | B | ✅ Completed |
| LIB11-006 | A heading anchor clicked in the operator's reading column also writes the section's absolute link to the clipboard and confirms 'Link copied', without adding client JS to DocumentBody or the public tree | nextjs-implementer | INFRA | 2 | B | ✅ Completed |
| LIB11-003 | Wire /library/[documentId] to documents.byId: session first, then the device probe, then the real document with assetBase /library/<id>/assets and provenance shared with /d/<token>; not-found at 404 inside the shell, asleep and unauthorized device states named, and the share no-op deleted | nextjs-implementer | INFRA | 5 | C | ✅ Completed |
| LIB11-004 | Sprint-11 gate lane, flow 1: document 12 in the operator's reading column and at /d/share-e2e-figures show 5 decoded figures each, the same 672px measure, the same full-bleed chart, 328 words and no operator chrome in the measure, with operator figures served by the authed route with Postgres-matching bytes; surface-policy amendment and sealed RED | nextjs-implementer | FEATURE | 8 | D | ✅ Completed |
| LIB11-005 | Sprint-11 gate lane, flow 2: in document 18's reading column the one stored citation renders with its source title and absolute href and is followed, the 14 heading ids equal /d/share-e2e-long's, the Latency under batch load anchor lands, copies its link and reopens there, and the long column matches the public band; sealed RED | nextjs-implementer | FEATURE | 3 | E | ✅ Completed |
| EDGE11-001 | Deploy the sprint-11 Worker to the real docs.holocrnlib.com zone after proving the device leg landed and that Cloudflare Access admits the Worker's service token on the device asset path; prove the reading column's boundary live with credential-free cases; rollback recorded | cloudflare-workers-implementer | INFRA | 5 | F | ✅ Completed |

**Waves:** A(6: PLAT11-001 ∥ PLAT11-002 ∥ LIB11-007 ∥ DESIGN11-001 ∥ DESIGN11-002 ∥ DESIGN11-003) → B(4: PLAT11-003 ∥ LIB11-001 ∥ LIB11-002 ∥ LIB11-006) → C(1: LIB11-003) → D(1: LIB11-004) → E(1: LIB11-005) → F(1: EDGE11-001) — 14 tasks · 55 points · 0 dark

**Dark tasks:** none

> **Promotion weight, stated plainly:** the sketch said ~4 items / 8–13 pts; the committed decomposition is 14 tasks / 55 pts (~4.2x the band's top; the seven lenses independently landed at 32–52 before the operator added the production deploy). The sketch assumed one procedure plus a parity spec. It did not see that the operator mount has no asset path for any document, that `DocumentScreen` is off the reading grid with two no-op controls, that `get_document` lacks the band's fields, that the production BFF's MCP hop omits the Cloudflare Access pair, or that production has not been deployed since sprint 07. Declared deviations (gate sentence unchanged — its `seeded document 1` is document 12; the scenario's 6 citations are the seed's 1) live in the SPRINT.md.

#### Next Sprint Tasks

Generated by /kb-sprint-tasks-plan on 2026-09-18 (published by `sprint_handoff.py publish-initial` in d695cb681)

- TASK-PLAT11-001.md
- TASK-PLAT11-002.md
- TASK-LIB11-007.md
- TASK-DESIGN11-001.md
- TASK-DESIGN11-002.md
- TASK-DESIGN11-003.md
- TASK-PLAT11-003.md
- TASK-LIB11-001.md
- TASK-LIB11-002.md
- TASK-LIB11-006.md
- TASK-LIB11-003.md
- TASK-LIB11-004.md
- TASK-LIB11-005.md
- TASK-EDGE11-001.md

#### Dependencies
- Blocks: Sprints 12, 20 · Dependent on: Sprints 01, 07

#### PRD Coverage
`05-uc-lib` (UC-LIB-03) · `10-technical-requirements/07-ui-infrastructure` · `11-e2e-testing-criteria`

#### Capability Coverage
- **CAP-EDGE-01**: one renderer module, two mounts, differing only by `assetBase`

---

### Sprint 12: One document, one link, verified before it is sent
<a id="sprint-12-publish-a-document-and-hand-over-one-link"></a>

**Sequence:** 12 · **Timeline:** Phase 3 · **Status:** ✅ Accepted (2026-09-24 — gate verified 33/33) · **Fidelity:** committed
**Proposed by:** `nextjs-planner` (implementation planner; gate fusion and flow reconciliation) · `trpc-planner` (CAP-BFF-04 owner) · `mcp-planner` (device hop, error taxonomy, live probes) · `mastra-planner` (seed ruling, share_token integrity) · `frontend-designer` (placement ruling, forbidden surfaces) · `shadcn-ai-elements-planner` (registry truth; no tasks, by choice) · `betterauth-planner` (CSRF surface, boundary regression) · `cloudflare-workers-planner` (deploy ruling, live zone measurement) — promoted from provisional by `/kb-sprint-tasks-plan` 2026-09-20 (all eight lenses DELIVERED; one flow-reconciliation round; proposals staged at `.tmp/kb-sprint-tasks-plan/sprint-12-one-document-one-link-verified-before-it-is-sent/`), authored against the codebase as it is now.
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** An operator toggling share on a previously-unshared document sees its `https://docs.holocrnlib.com/d/<token>` URL appear in the same view, with no navigation.
**Entrypoint:** The operator web app — the `ShareControl` on `/library/[documentId]` or the row control on `/library`, signed in with the device awake.
**Before (re-validated at promotion, observed 2026-09-19/20 at HEAD 4f2cb6699):** The roadmap-time `before` was stale — it said `ShareControl` "is built with switch, copy field and open-real-URL affordances", which was true when written and false once sprint 11 landed. The gate is RED at every layer. `app/(app)/library/actions.ts:11-13` exports `toggleShare` as an EMPTY function body, handed to both `LibraryScreen` mounts (`LibraryData.tsx:122,181`). The BFF has no mutation at all: `server/trpc/routers/documents.ts` exports only `list`, `search`, `byId`, all queries, and `grep -rn useMutation packages/web` returns zero hits. The row cannot present a URL in principle: `list_documents` selects no `share_token`, so `LibraryDocument.url` is always `undefined` and `LibraryRowActions`' Open and Copy never render. `ShareControl` — the only component that can present a URL — is mounted NOWHERE (sprint 11 unmounted it; `DocumentScreen.tsx:59-62`) and renders the URL only as an anchor href, never as text. Three facts nothing had looked at: `documents.share_token` is bare nullable `text` (`migrations/0000:141`) with NO unique constraint and NO index anywhere, while `selectPublicArticle` authorizes strangers on it with `LIMIT 1`; NO previously-unshared figure-bearing document exists in any seed mode; and `ChatsScreen.tsx:219-226` already mounts `LibraryRow` inside a conversation with no-op share handlers — verbatim the edge scenario's negative control. The DEVICE half is already correct and is not the gap (live-verified: `share_document` mints `mcp-<uuid>` idempotently, `buildPublicShareUrl` emits the literal production host from a hardcoded constant even locally, and the gateway registers every tool with no scope filter so the web key already reaches both). On the deployed zone a credential-free `POST /api/trpc/documents.share` answers `404 "No procedure found on path"` while `documents.byId` answers `401` — that split is this sprint's live RED.
**Demonstrates:** UC-SHARE-01

> Binding: the BFF passes `shareUrl` through **verbatim** and never constructs it — the URL shape is frozen because the MCP tool describes exactly that shape to every agent session. Build **no** preview component; preview is a plain anchor to the real public URL.

> `T-SHARE-016` is a RELEASE gate. This sprint uses the two automated locked flows plus a first-contact step on the operator's own Mac against the real zone.

#### Test Steps

Promoted 2026-09-20. The 33 verbatim steps live in the sprint's own `SPRINT.md`
(`tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/SPRINT.md`), between the
`TESTING-GATE-START` / `TESTING-GATE-END` markers, each carrying its `exercises:` trailer; step 33
is the unbound first-contact step. Both locked flows replay their steps:
`UC-SHARE-01/publish-copy-and-see-the-recipient-s-actual-page` (steps 1-6, 11-20, 26, 27) and
`UC-SHARE-01/one-document-one-link-and-nothing-else-is-shareable` (steps 1-6, 21-27); flow closure
verified (`flow_coverage_check`: prd_flows=2, human_flows=2, 33 gate steps, 23 bound, first contact
ok, deferred journeys 1).

#### Tasks

| ID | Title | Agent | Type | Points | Wave | Status |
|----|-------|-------|------|--------|------|--------|
| PLAT12-001 | Enforce one live share link per token in Postgres with a partial unique index | mastra-implementer | INFRA | 2 | A | ⬜ Pending |
| BFF12-001 | Two device write hops through the one callDeviceTool, and stop the hop turning the device's NOT_FOUND into a device fault | mcp-implementer | FEATURE | 5 | A | ⬜ Pending |
| DESIGN12-001 | ShareControl becomes the one share surface: Public link label, one selectable untruncated URL readout, useId, and a real failed-write state | frontend-designer | DESIGN | 3 | A | ⬜ Pending |
| DESIGN12-002 | Row share presentation, and close the two dormant forbidden share surfaces | frontend-designer | DESIGN | 3 | B | ⬜ Pending |
| BFF12-002 | documents.share and documents.unshare: the BFF's first mutations, shareUrl verbatim, revocationSlaSeconds 60 | trpc-implementer | FEATURE | 3 | B | ⬜ Pending |
| E2E12-001 | Sprint-12 lane: gated chromium collection, the one share-affordance census, the fail-closed world reader, and the additive surface-policy amendment | nextjs-implementer | INFRA | 3 | B | ⬜ Pending |
| AUTH12-001 | Prove the share mutation refuses every cookie-less, forged, proxy-bypassed and revoked caller at zero device cost | nextjs-implementer | INFRA | 3 | C | ⬜ Pending |
| LIB12-001 | The Library row's Share action mints a link and shows it in place, with no navigation | nextjs-implementer | FEATURE | 5 | C | ⬜ Pending |
| LIB12-002 | Mount the document's Public link control in route chrome, outside the reading column | nextjs-implementer | FEATURE | 3 | D | ⬜ Pending |
| LIB12-003 | Render zero-affordance share surfaces so the six-route census can count forbidden kinds as zero | nextjs-implementer | FEATURE | 3 | E | ⬜ Pending |
| E2E12-002 | Core locked flow: publish, copy, and see the recipient's actual page | nextjs-implementer | FEATURE | 5 | E | ⬜ Pending |
| E2E12-003 | Edge locked flow: two surface kinds, one token per document | nextjs-implementer | FEATURE | 3 | E | ⬜ Pending |
| EDGE12-001 | Deploy the sprint-12 Worker to docs.holocrnlib.com with a recorded rollback and a credential-free live proof that documents.share exists and is still guarded | cloudflare-workers-implementer | INFRA | 3 | F | ⬜ Pending |

**Waves:** A(3: PLAT12-001 ∥ BFF12-001 ∥ DESIGN12-001) → B(3: DESIGN12-002 ∥ BFF12-002 ∥ E2E12-001) → C(2: AUTH12-001 ∥ LIB12-001) → D(1: LIB12-002) → E(2: E2E12-002 ∥ E2E12-003) → F(1: EDGE12-001) — 12 tasks · 41 points · 0 dark

**Dark tasks:** none

> **Promotion weight, stated plainly:** the sketch said ~4 items / 8–13 pts; the committed decomposition is 12 tasks / 41 pts (~3x the band's top; four lenses independently called the band wrong by 3–4x before seeing each other's numbers). The sketch priced "two mutations plus clipboard and new-tab behaviour on ALREADY-BUILT controls". That premise expired when sprint 11 landed: it unmounted the only control that can present a URL, and its gate now forbids the place the PRD says to put it back. The sketch also could not see that this BFF has never carried a mutation of any kind, that no unshared figure-bearing document exists in any seed mode, or that `documents.share_token` has no uniqueness constraint. Declared deviations (gate sentence unchanged) live in the SPRINT.md.

#### Next Sprint Tasks

Generated by /kb-sprint-tasks-plan on 2026-09-20

- TASK-PLAT12-001.md
- TASK-BFF12-001.md
- TASK-DESIGN12-001.md
- TASK-DESIGN12-002.md
- TASK-BFF12-002.md
- TASK-E2E12-001.md
- TASK-AUTH12-001.md
- TASK-LIB12-001.md
- TASK-LIB12-002.md
- TASK-E2E12-002.md
- TASK-E2E12-003.md
- TASK-EDGE12-001.md

#### Dependencies
- Blocks: Sprints 13, 14 · Dependent on: Sprint 11

#### PRD Coverage
`07-uc-share` (UC-SHARE-01) · `10-technical-requirements/04-api-design` · `10-technical-requirements/09-capability-chains` · `10-technical-requirements/07-ui-infrastructure` · `10-technical-requirements/10-routing` · `11-e2e-testing-criteria`

#### Capability Coverage
- **CAP-BFF-04**: share it and get back a link whose shape has not changed

---

### Sprint 13: What is public under his name is answerable by scanning
<a id="sprint-13-scan-what-is-public-across-the-library"></a>

**Sequence:** 13 · **Timeline:** Phase 3 · **Status:** ✅ Accepted (2026-09-27 — operator acceptance; 12/12 tasks landed reviewed; gate 36/41 judged pass with both product failures fixed via FIX-GATE-12/36 and re-verified at trunk; person-only steps 19,21-24 deferred by operator decision) · **Fidelity:** committed
**Proposed by:** `nextjs-planner` (implementation planner; gate fusion and flow execution) · `mastra-planner` (seed owner; device keyset cursor and release) · `trpc-planner` (CAP-BFF-04 owner; invalidation) · `frontend-designer` (row, chip and empty-state presentation) · `cloudflare-workers-planner` (Worker deploy) · `mcp-planner` (count-source and cursor-owner rulings; no tasks)
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** An operator scanning `/library` sees the set of rows marked public equal exactly the document ids Postgres reports as `is_public`.
**Entrypoint:** The operator web app at `/library` with the shared filter chip available, signed in with the device awake.
**Before (re-validated at promotion, observed 2026-09-24 at HEAD 91c34a0af):** Observed at HEAD 91c34a0af on 2026-09-24. The page code was read and the world measured by mastra-planner (read-only psql on sprint 10's identical search world); I did not re-run it. DEFAULT WORLD: the 19 seeded documents are all public, and /library shows 19 rows with 19 dots, so the gate sentence already holds there (the operator overrode this stop). R5 WORLD, the scenarios' world: 200 documents, 26 public, 174 private; the cell research + deep + published is 35 with 7 public. /library prefetches `{limit: 50}` (lib/trpc/client.ts:22). The BFF caps limit at 50 (documents.ts:67). The device caps at 100, never reads `cursor`, and always returns `nextCursor: null` (executor.ts:1716-1759). LibraryData.tsx:110 is a single `useSuspenseQuery` with no next page. So the operator sees `50 of 200 documents` and 50 rows, and NONE of them is public: the 26 public rows sit at ranks 143-200. Rows 51-200 cannot be reached by any control, cursor or URL. The public count is shown nowhere on the unfiltered page: the Share state control reads only `Share state` (FilterBar.tsx:104-106). A public row differs from a private one only by an 8px dot's fill, with no word (ShareStatePip.tsx:52-62). The row `Share` action is an empty Server Action (actions.ts:11-13). Sprint 12's LIB12-001 replaces it, but its `documents.list.queryKey()` invalidation stamps `{type:"query"}` (@trpc/tanstack-react-query dist/index.mjs:298, :592-598) and would miss an infinite list. `Shared` alone already lists 26 correct rows today (sprint 10 pins it), so filtering is not the RED. The unfiltered scan is.
**Demonstrates:** UC-SHARE-02

> **Operator decision (2026-09-23):** the gate sentence already holds on the default 19-document world (every document public). The operator chose to commit anyway; the gate is proven on the scenarios' 200-document world, where it is RED.

> `frontend-designer`: share **state** stays on the row, share **actions** live in the overflow menu — never move the pip behind a menu. The settle pulse fires on the mutation settling, never on the optimistic write.

#### Test Steps

Promoted 2026-09-24. The 41 verbatim steps live in the sprint's own `SPRINT.md`
(`tasks/sprint-13-what-is-public-under-his-name-is-answerable-by-scanning/SPRINT.md`), between the
`TESTING-GATE-START` / `TESTING-GATE-END` markers, each carrying its `exercises:` trailer; step 41
is the unbound first-contact step. Both locked flows replay their steps:
`UC-SHARE-02/share-state-is-readable-by-scanning-and-the-public-set-is-one-filter-a` (steps 13-18) and
`UC-SHARE-02/a-toggled-row-changes-state-immediately-and-warns-against-re-sharing` (steps 26-30, 32);
flow closure verified (`flow_coverage_check`: prd_flows=2, human_flows=2, 41 gate steps, 12 bound,
first contact ok, deferred journeys 1).

#### Tasks

| ID | Title | Agent | Type | Points | Wave | Status |
|----|-------|-------|------|--------|------|--------|
| PLAT13-001 | Give the device's list_documents a real keyset cursor so every row of a filtered or unfiltered archive is reachable | mastra-implementer | FEATURE | 3 | A | ⬜ Pending |
| E2E13-001 | Sprint-13 lane: one collection flag for every sprint-13 playwright spec, a read-only fail-closed R5 world reader, and the evidence writer | nextjs-implementer | INFRA | 2 | A | ⬜ Pending |
| DESIGN13-001 | A public row states `Public` beside its pip, in a reserved gutter, fading in on settle | frontend-designer | DESIGN | 3 | A | ⬜ Pending |
| DESIGN13-002 | The Share state filter control shows the archive-wide public count without being opened | frontend-designer | DESIGN | 2 | A | ⬜ Pending |
| LIB13-001 | Every Library row is reachable in one view: the list becomes a cursor-paged infinite query behind an explicit Show more | nextjs-implementer | FEATURE | 5 | B | ⬜ Pending |
| LIB13-002 | The archive-wide public count is fetched with the page and fed as `<n> public` into the Share state facet summary | nextjs-implementer | FEATURE | 3 | C | ⬜ Pending |
| DESIGN13-003 | The Shared filter with nothing public states `Nothing is public`, not a generic no-matches | frontend-designer | DESIGN | 2 | C | ⬜ Pending |
| BFF13-002 | A settled share or unshare refetches every loaded page of the infinite Library list and the Shared-count query, never documents.search, and does not settle until that refetch has landed | trpc-implementer | FEATURE | 2 | D | ⬜ Pending |
| E2E13-002 | Core locked flow: share state readable by scanning all 200 rows, and the public set one filter away | nextjs-implementer | FEATURE | 5 | D | ⬜ Pending |
| E2E13-003 | Edge locked flow: document 200 toggled from its row changes state and counts in place, reads Public before any further action, and is restored in a finally block | nextjs-implementer | FEATURE | 3 | E | ⬜ Pending |
| PLAT13-002 | Ship the paging device to the holocron host through the release-archive pipeline and verify it live | mastra-implementer | INFRA | 3 | F | ⬜ Pending |
| EDGE13-001 | Deploy sprint 13's Worker to docs.holocrnlib.com with a recorded rollback and a credential-free proof that documents.list is still fully guarded and leaks no list or count data unauthenticated | cloudflare-workers-implementer | INFRA | 3 | F | ⬜ Pending |

**Waves:** A(4: PLAT13-001 ∥ E2E13-001 ∥ DESIGN13-001 ∥ DESIGN13-002) → B(1: LIB13-001) → C(2: LIB13-002 ∥ DESIGN13-003) → D(2: BFF13-002 ∥ E2E13-002) → E(1: E2E13-003) → F(2: PLAT13-002 ∥ EDGE13-001) — 12 tasks · 36 points

**Dark tasks:** none

> **Promotion weight, stated plainly:** the sketch said ~4 items / 5–8 pts; the committed decomposition is 12 tasks / 36 pts. The sketch could not see that the device has never paged (`nextCursor` is hard-coded `null`), that no public count is visible anywhere on the unfiltered page, and that a public row carries no word — only an 8px dot's fill.

#### Next Sprint Tasks

Generated by /kb-sprint-tasks-plan on 2026-09-24

- TASK-PLAT13-001.md
- TASK-E2E13-001.md
- TASK-DESIGN13-001.md
- TASK-DESIGN13-002.md
- TASK-LIB13-001.md
- TASK-LIB13-002.md
- TASK-DESIGN13-003.md
- TASK-BFF13-002.md
- TASK-E2E13-002.md
- TASK-E2E13-003.md
- TASK-PLAT13-002.md
- TASK-EDGE13-001.md

#### Dependencies
- Blocks: — · Dependent on: Sprint 12

#### PRD Coverage
`07-uc-share` (UC-SHARE-02)

#### Capability Coverage
- **CAP-BFF-04**: share state on every row, and a filter of its own
- **CAP-EDGE-01**: EDGE13-001 ships the sprint to the real zone

---

### Sprint 14: Revocation is one click and a stated bound
<a id="sprint-14-take-a-share-back-inside-sixty-seconds"></a>

**Sequence:** 14 · **Timeline:** Phase 3 · **Status:** 🟠 In flight · **Fidelity:** committed
**Proposed by:** `nextjs-planner` (implementation planner; gate fusion and flow execution) · `frontend-designer` (statement surface and copy) · `trpc-planner` (CAP-BFF-04 owner; the one share hook and the single 60) · `mastra-planner` (seed/world owner; device proof and production canary) · `cloudflare-workers-planner` (CAP-EDGE-01 owner; deploy and real-zone lane) · `mcp-planner` (tool-contract rulings; no tasks)
**Milestone:** — · **Branch:** — · **PR:** —

#### Human Testing Gate

**Gate:** An operator unsharing a document from its Library row is told at that moment that its public link stops working within 60 seconds, a stated bound its previously-working public URL keeps by serving the withdrawn page inside it.
**Entrypoint:** The operator web app — the unshare action on a `/library` row, then the public reader page at that document's `/d/<token>` URL polled from a second browser on a different network.
**Before (re-validated at promotion, observed 2026-09-30 at HEAD d12eeddb9):** Observed at HEAD d12eeddb981efed8ce10596ae554a14a109d045b on 2026-09-30. I read the code and made one read-only production probe; I did not boot the local stack. THE REWORDED GATE IS RED TODAY. At the moment of a row unshare, nothing tells the operator any bound. `documents.unshare` returns `revocationSlaSeconds: 60` (packages/web/server/trpc/routers/documents.ts:143-155), but no client code reads it: grepping packages/web/{components,app,lib} for `revocationSlaSeconds` finds nothing. The unshare's onSuccess only clears the link and invalidates (packages/web/components/library/useShareMutation.ts:61-73); there is no toast, no live region, no row text, and no `[data-share-affordance="revocation-bound"]` anywhere. After the press, the row just empties. The only place the operator ever sees 60 is the Document screen, BEFORE any action, from a hardcoded prop (packages/web/components/molecules/ShareControl.tsx:86, packages/web/components/library/DocumentShareBar.tsx:34). The BFF's 60 is itself a literal (documents.ts:79), tied only by a comment to the header strings at packages/web/proxy.ts:157-158, with twins at app/(public)/d/[token]/assets/[id]/route.ts:26-27 and opengraph-image/route.ts:62-63. A refused unshare (device unreachable) names nothing: the hook has no onError. The row correctly does not flip (useShareMutation.ts:16-29), but the operator cannot tell whether the link is dead. WHAT ALREADY WORKS (the timing half of the sentence, most likely green by construction). A public row's `···` menu offers `Unshare` (packages/web/components/molecules/LibraryRowActions.tsx:69-76). It fires one `unshare_document` hop (packages/web/server/device/mcp.ts:730-736), which nulls the token (packages/platform/src/mcp/executor.ts:1983-1999), so a re-share mints a new `mcp-<uuid>` (executor.ts:1958) and the row shows it (LibraryRow.tsx:134-136). proxy.ts caches the live document and the withdrawn 404 for 60 s (proxy.ts:380-385). On the real zone today, a never-minted `https://docs.holocrnlib.com/d/mcp-e7425a58-9fbc-4ec7-866c-f40698f1d38e` answered 404 `This document is no longer shared.` with `cache-control: public, max-age=60, s-maxage=60` and `cloudflare-cdn-cache-control: max-age=60`: MISS, then HIT with `age: 2`, colo MCI. No production canary exists (`.tmp/PLAT14-002/canary.json` absent), `verify-auth-deployed.mjs` has no `withdrawn-bound` case, and packages/web/e2e/sprint-14/ and packages/platform/tests/integration/sprint-14/ do not exist, so every new run_cmd prints `No tests found` or a missing-file error.
**Demonstrates:** UC-SHARE-03

> **Operator decisions (2026-09-30):** (1) Revocation is permanent — `unshare_document` keeps nulling `share_token`, a re-share mints a new token, and a withdrawn link never resolves again (spec corrected in `d12eeddb9`). (2) The roadmap-time gate sentence ("…sees its previously-working public URL serve the withdrawn page within sixty seconds") already held by construction; the operator chose to reword it to require the stated bound. The sentence above is `nextjs-planner`'s rewording, approved at promotion.

#### Test Steps

Promoted 2026-09-30. The 44 verbatim steps live in the sprint's own `SPRINT.md`
(`tasks/sprint-14-revocation-is-one-click-and-a-stated-bound/SPRINT.md`), between the
`TESTING-GATE-START` / `TESTING-GATE-END` markers, each carrying its `exercises:` trailer; step 44
is the unbound first-contact step. The three locked flows replay their steps:
`UC-SHARE-03/one-action-revokes-the-bound-is-stated-and-the-link-is-dead-inside-it` (steps 14-19),
`UC-SHARE-03/the-recipient-s-saved-link-stays-withdrawn-and-a-re-share-issues-a-new` (steps 20-22) and
`journeys/j-audit-and-revoke` (steps 25-29, post-integration); flow closure verified (`flow_coverage_check`:
prd_flows=3, human_flows=3, 44 gate steps, 14 bound, first contact ok, deferred journeys 1).

#### Tasks

| ID | Title | Agent | Type | Points | Wave | Status |
|----|-------|-------|------|--------|------|--------|
| BFF14-001 | The stated revocation bound is the TTL the Worker's public headers are built from, not a second literal | trpc-implementer | INFRA | 3 | A | ⬜ Pending |
| DESIGN14-001 | The unshare statement has one presentational source: the row sentence, the announcement toast and the refusal toast | frontend-designer | DESIGN | 2 | A | ⬜ Pending |
| E2E14-001 | Sprint-14 revocation lane: one collection flag, a self-healing document-200 arrange, an anonymous public-link probe that parses the cache bound, and the evidence writer, over sprint 13's R5 world reader | nextjs-implementer | INFRA | 2 | A | ⬜ Pending |
| PLAT14-001 | Pin permanent, idempotent revocation at the device boundary: a withdrawn token 404s for its page and every figure, repeated and concurrent unshares are no-ops, and no re-share (of a seeded or a minted link) ever brings a withdrawn token back | mastra-implementer | INFRA | 3 | A | ⬜ Pending |
| PLAT14-002 | Give the real-zone revocation lane its world: one reusable production canary document, created once and read by status, that EDGE14-002 shares and unshares over the host, never a document the operator gave out | mastra-implementer | INFRA | 3 | A | ⬜ Pending |
| BFF14-002 | The one share hook holds the settled bound, announces it, and announces a refusal; nothing else writes useShareMutation.ts | trpc-implementer | FEATURE | 5 | B | ⬜ Pending |
| LIB14-001 | The Library's two islands hand each row the bound its settled unshare stated, so the row can say it where the address was | nextjs-implementer | FEATURE | 1 | C | ⬜ Pending |
| E2E14-002 | Core locked flow: one press of Unshare on document 200's row states 60 seconds at the settle, and its warm public link is withdrawn inside that bound | nextjs-implementer | FEATURE | 5 | D | ⬜ Pending |
| E2E14-003 | AC-5 locked flow: a saved link revoked from its row stays withdrawn past the stated bound, and a re-share from the same row issues a new link while the saved one stays dead | nextjs-implementer | FEATURE | 3 | D | ⬜ Pending |
| EDGE14-001 | Ship sprint 14 to docs.holocrnlib.com with the rollback target recorded first, and add a credential-free verifier case that the zone's withdrawn page carries one coherent 60-second bound | cloudflare-workers-implementer | INFRA | 3 | D | ⬜ Pending |
| E2E14-004 | Journey j-audit-and-revoke end to end: the shared set equals Postgres, chips and query hold, one unshare states its bound, the old link is a 404 withdrawn page, and a re-share mints a new token | nextjs-implementer | FEATURE | 5 | E | ⬜ Pending |
| EDGE14-002 | Measure the 60-second revocation bound on the real zone (T-SHARE-012): share the canary, warm it, unshare it, poll three vantages for 120 seconds, prove a re-share mints a new link, and always leave the canary private | cloudflare-workers-implementer | INFRA | 5 | E | ⬜ Pending |

**Waves:** A(5: BFF14-001 ∥ DESIGN14-001 ∥ E2E14-001 ∥ PLAT14-001 ∥ PLAT14-002) → B(1: BFF14-002) → C(1: LIB14-001) → D(3: E2E14-002 ∥ E2E14-003 ∥ EDGE14-001) → E(2: E2E14-004 ∥ EDGE14-002) — 12 tasks · 40 points

**Dark tasks:** none

> **Promotion weight, stated plainly:** the sketch said ~5 items / 8–13 pts; the committed decomposition is 12 tasks / 40 pts. The mutation the sketch counted already landed in sprints 12/13; `nextjs-planner`: "What is genuinely left is small in product code and large in proof" — the stated bound, a named refusal, one TTL constant, three locked flows (one polls a revoked link for two minutes), a Worker deploy, a production canary and a real-zone timing lane.

#### Next Sprint Tasks

Generated by /kb-sprint-tasks-plan on 2026-09-30

- TASK-E2E14-001.md
- TASK-DESIGN14-001.md
- TASK-BFF14-001.md
- TASK-PLAT14-001.md
- TASK-PLAT14-002.md
- TASK-BFF14-002.md
- TASK-LIB14-001.md
- TASK-E2E14-002.md
- TASK-E2E14-003.md
- TASK-EDGE14-001.md
- TASK-E2E14-004.md
- TASK-EDGE14-002.md

#### Dependencies
- Blocks: — · Dependent on: Sprints 05, 12

#### PRD Coverage
`07-uc-share` (UC-SHARE-03) · `10-technical-requirements/04-api-design`

#### Capability Coverage
- **CAP-BFF-04**: unshare uses `unshare_document`; `revocationSlaSeconds` — derived from the one TTL constant the public headers are built from — returned so the UI states the bound as fact
- **CAP-EDGE-01**: the 60s revocation bound measured against the real zone (EDGE14-002 on the PLAT14-002 canary)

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
