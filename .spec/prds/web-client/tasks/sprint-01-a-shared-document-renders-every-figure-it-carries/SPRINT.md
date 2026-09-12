---
sprint: 1
sequence: 1
slug: a-shared-document-renders-every-figure-it-carries
timeline: Phase 1
status: Accepted
fidelity: committed
prd: .spec/prds/web-client/README.md
roadmap: .spec/prds/web-client/ROADMAP.md
planned_from_roadmap_sha: cf7e8ebf215f70a374933acae09bd99719cfeb7c4a1f6c42b275b489189b7fa1
planned_from_source_sha: 5b97fa5dfa6df48a80e3517dbdb3e29388f0b031
source_kind: git-head
planned_at: 2026-08-31T19:44:27Z
planned_by: kb-sprint-tasks-plan v4.8
proposed_by: nextjs-planner + mastra-planner + cloudflare-workers-planner + frontend-designer + trpc-planner + mcp-planner + betterauth-planner + shadcn-ai-elements-planner + aisdk-planner
task_count: 17
points_total: 56
---

# Sprint 01: A shared document renders every figure it carries

**Status:** Accepted
> Progress: 17/17 tasks completed · updated 2026-09-02T17:54:12Z
> Status-Note: Accepted by the operator (human testing gate) 2026-09-03. Machine gate verdict was **blocked** solely on steps 9/32/33 — D7 wiring gaps (wholesale test-suite steps, not product observables); all 30 executed product steps passed with 0 failures (see GATE-RESULTS.md + gate-verification.json, 33/33 recomputed, 0 discrepancies). Follow-up done 2026-09-12: steps 9/26/32/33 rewritten as product observables and step 33 split into 33–35 (35 steps), each new command proven against real services — see GATE-AMENDMENT-WEB01.md. Step 35 can pass only after the operator pushes `main`.
**Sequence:** 1
**Timeline:** Phase 1
**Fidelity:** committed
**Proposed by:** fused from all nine lenses — `nextjs-planner` (assembly + token ruling) · `mastra-planner` (device slice + retoken ruling) · `cloudflare-workers-planner` (edge slice + boundary-module ruling) · `frontend-designer` (figure + grid) · `trpc-planner` · `mcp-planner` · `betterauth-planner` · `shadcn-ai-elements-planner` · `aisdk-planner`

## Overview

Make the existing public reader a real, cold-bootable Cloudflare Worker path. The committed slice
seeds representative documents and image assets, preserves the incumbent origin HTML response,
adds JSON content negotiation, validates share tokens before privileged origin access, serves
document assets, corrects figure containment and full-bleed layout, and proves the whole path with
the real Worker, Postgres, origin, filesystem, and browser.

## Human Testing Gate

**Gate:** A stranger with no login opens `https://<built-worker>/d/share-e2e-figures` and sees all five of that document's figures rendered in full, none of them cropped.

**Entrypoint:** The public reader page `/d/<token>` served by the built `packages/web` Cloudflare Worker (vinext build + `wrangler dev --local`, booted by `pnpm e2e:web`), opened in a fresh private browser window with no login — the same route and URL shape `docs.holocrnlib.com/d/<token>` serves in production. A raw `curl` of that same URL is the headless observation of the same surface.

**Before (RED at sprint start):** The only way to reach that route today is `pnpm web:dev`; `packages/web` has no `wrangler.jsonc` and nothing that produces a worker artifact, so no real response header can be observed anywhere. The route renders `app/(public)/d/[token]/page.tsx`, whose `getPublicDocument()` returns a hardcoded stub, so the page paints "Untitled" and "This document has no content yet." with ZERO figures. There is no `/d/<token>/assets/<id>` route. The origin's `GET /article/:shareToken` calls `articleHtml()` unconditionally (`hono-app.ts:160`), so a Server Component rendering markdown has nothing to start from. `seed:e2e` creates 17 public documents and zero `document_assets`, and no token named `share-e2e-figures` exists at all. Separately `Figure.tsx`'s img carries `object-cover`, which crops rather than contains, and it emits `[grid-column:full]` against a `grid-template-columns` that defines no such line name — so even once bytes arrive, a wide chart would render cropped and would not break the measure. There is no `@playwright/test`, cypress or puppeteer in any workspace `package.json`; `.e2e/` holds only `maestro/`.

**Demonstrates:** UC-READ-01

## Human Test Deliverable

A stranger can cold-boot the seeded public-reader stack and observe a five-figure document at the
real Worker surface, with full frames, valid captions, the expected cache and privacy headers,
no client-JavaScript dependency, and fail-closed behavior for missing, hostile, or cross-document
asset requests.

### Test Steps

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
19. Confirm a seeded document with no assets is unaffected and the pipeline invents no figures: `curl -s http://127.0.0.1:8788/d/share-e2e-plain | grep -c '<img'` — prints 0, and `curl -s http://127.0.0.1:8788/d/share-e2e-plain | grep -c 'Seeded e2e document'` prints 2 (expected count is 2 under the current RSC payload shape: once as article body text and once in the hydration payload — the RSC hydration payload includes the rendered text).   `exercises: PLAT-001, PLAT-002`
20. In DevTools Network filter on `assets/` and reload — exactly 3 requests to `/d/share-e2e-figures/assets/<id>` appear, each status 200 with a content-type beginning `image/`.   `exercises: WEB-006`
21. In DevTools Network select the `/d/share-e2e-figures` document request — its `cache-control` response header reads exactly `public, max-age=60, s-maxage=60`.   `exercises: WEB-007`
22. On that same document request, read the `cloudflare-cdn-cache-control` response header — it reads exactly `max-age=60`.   `exercises: WEB-007`
23. Run `curl -si http://127.0.0.1:8788/d/share-e2e-figures | grep -ci -e '^set-cookie' -e '^vary'` — prints 0.   `exercises: WEB-007, WEB-003`
24. Fetch the page with no JavaScript at all: `curl -s http://127.0.0.1:8788/d/share-e2e-figures | grep -o '<img' | wc -l` — prints 10 (expected count is 10 under the popover composition: 5 inline reading-column imgs + 5 native `<div popover>` zoom clones, zero client JS — the composition asserted by WEB-010 AC-1).   `exercises: WEB-004, UI-003`
25. Load the same URL in a browser profile with JavaScript disabled — the 5 figures still render and the page carries no console error; then run `pnpm --filter @holocron/web verify:public-tree` — exits 0, proving `error.tsx` is the only client-directive file in the public tree (comment mentions of `"use client"` do not count).   `exercises: UI-003`
26. Against the Worker from step 11, compare every figure on `/d/share-e2e-figures` with the committed golden file `packages/web/e2e/golden/document-body/share-e2e-figures.html`, from the repo root with `DATABASE_URL` still pointing at the database seeded in step 2. (a) Run `curl -s -o .tmp/share-e2e-figures.html -w '%{http_code}\n' http://127.0.0.1:8788/d/share-e2e-figures` — prints 200. (b) Run `perl -0ne 'print "$1\n" while /(<figure\b.*?<\/figure>)/gs' .tmp/share-e2e-figures.html | perl -pe 's/ ([A-Za-z][A-Za-z-]*)="/ \L$1\E="/g; s#"/>#">#g; s#http://127\.0\.0\.1:4111#{{originBase}}#g' | sed -f <(psql "$DATABASE_URL" -Atc "SELECT 's#' || f.id || '#{{asset' || (row_number() OVER (ORDER BY f.original_name) - 1) || '}}#g' FROM document_assets a JOIN documents d ON d.id::text = a.document_id JOIN file_objects f ON f.id::text = a.file_object_id WHERE d.share_token = 'share-e2e-figures'") | diff - <(grep '^<figure' packages/web/e2e/golden/document-body/share-e2e-figures.html) && echo "figures identical to golden: $(grep -c '^<figure' packages/web/e2e/golden/document-body/share-e2e-figures.html)"` — prints only `figures identical to golden: 5`. This compares each served figure's caption text, sanitised `src` and `alt`, and full markup with the golden. The seeded asset ids and origin base become the golden's `{{assetN}}` and `{{originBase}}` placeholders, and attribute names are lowercased and `<img …/>` loses its slash, which is how a browser serialises the same HTML. Any difference prints a `diff` and exits 1. (c) Run `diff <(perl -0ne 'print "$1\n" while /<button[^>]*><img [^>]*src="([^"]+)"/g' .tmp/share-e2e-figures.html | while read -r src; do case "$src" in http*) url="$src" ;; *) url="http://127.0.0.1:8788$src" ;; esac; curl -s -o .tmp/figure.bin "$url"; file -b .tmp/figure.bin | grep -oE '[0-9]+ x [0-9]+' | tr -d ' '; done) <(grep -oE 'golden-intrinsic: [0-9]+x[0-9]+' packages/web/e2e/golden/document-body/share-e2e-figures.html | cut -d' ' -f2) && echo "intrinsic dimensions identical to golden: $(grep -oE 'golden-intrinsic: [0-9]+x[0-9]+' packages/web/e2e/golden/document-body/share-e2e-figures.html | cut -d' ' -f2 | paste -sd' ' -)"` — prints only `intrinsic dimensions identical to golden: 2400x1600 1200x800 1200x800 1200x800 1200x800`, the pixel sizes `file` reads from the image bytes each figure actually serves. (d) Run `perl -0ne 'print "$1\n" while /(<img\b[^>]*>)/g' .tmp/share-e2e-figures.html | awk '/ (width|height|title)=/{n++} END{print "img tags: " NR ", with width/height/title: " n+0}'` — prints `img tags: 10, with width/height/title: 0`.   `exercises: WEB-005`
27. Run `node packages/web/scripts/verify-origin-boundary.mjs --case client-bundle-purity` — exits 0, proving the served `packages/web/dist/client` bundle (the wrangler `assets.directory`) carries zero `CF_ACCESS_CLIENT` / `cloudflare:workers` hits. The Worker on :8788 is optional for this scan; `pnpm e2e:web` still runs it against the live Worker.   `exercises: WEB-003`
28. Request a token that was never minted: `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8788/d/share-e2e-neverminted` — prints 404.   `exercises: WEB-002, WEB-004`
29. Request a path-traversal token: `curl -s -o /dev/null -w '%{http_code}\n' 'http://127.0.0.1:8788/d/..%2F..%2Fapi%2Fdocuments'` — prints 404.   `exercises: WEB-002, SEC-001`
30. Watch the origin terminal from step 7 while repeating the traversal request from step 29 — no new `GET /article/` line is printed, proving the origin fetch was never constructed.   `exercises: SEC-001, WEB-003`
31. Take one asset id observed in the Network panel and request it under the other seeded token: `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8788/d/share-e2e-plain/assets/<that-id>` — prints 404.   `exercises: SEC-001, WEB-006, PLAT-001`
32. Cold-boot the whole stack with one command and no servers started by hand. (a) From the repo root run `pnpm install --frozen-lockfile` — exits 0. (b) In a separate terminal run `DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod E2E_BASE_URL=http://127.0.0.1:18788 E2E_ORIGIN_URL=http://127.0.0.1:14111 node scripts/e2e-web.mjs --hold` — it seeds the database, builds the Worker, starts its own origin and Worker, and within about five minutes prints `e2e-web: services ready — origin http://127.0.0.1:14111 …, worker http://127.0.0.1:18788 …` followed by `e2e-web: holding — close stdin for a clean stop (exit 0)`. Hold mode runs no Playwright spec. The private ports keep the page you observe separate from the hand-started servers of steps 7 and 11. (c) In the step shell run `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:18788/d/share-e2e-figures` — prints 200. (d) Run `curl -s http://127.0.0.1:18788/d/share-e2e-figures | grep -o '<figure' | wc -l` — prints 5. (e) Press Ctrl-D in the harness terminal — it prints `e2e-web: exit 0 — hold released (stdin closed)` and exits 0; then `lsof -nP -iTCP:18788 -sTCP:LISTEN | wc -l` prints 0.   `exercises: WEB-009, WEB-010, SEC-001, UI-003, WEB-008`
33. Point the harness at a plain static server instead of the built worker. In a separate terminal run `python3 -m http.server 19999 --bind 127.0.0.1`, and confirm `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:19999/` prints 200. Then run `E2E_BASE_URL=http://127.0.0.1:19999 /usr/bin/time -p node scripts/e2e-web.mjs; echo "exit=$?"` — it prints `e2e-web: FAILED — the requested base URL is already served by something that is not a Next-on-Workers build` and `specs run: 0 (playwright not invoked)`, then a `real` time under 10 seconds and `exit=2`. Stop the static server with Ctrl-C.   `exercises: WEB-009`
34. Stage a stopped origin. Confirm `lsof -nP -iTCP:14111 -sTCP:LISTEN | wc -l` prints 0, then run `env -u DATABASE_URL E2E_ORIGIN_MODE=external E2E_ORIGIN_URL=http://127.0.0.1:14111 E2E_BASE_URL=http://127.0.0.1:18788 node scripts/e2e-web.mjs > .tmp/origin-down.log 2>&1; echo "exit=$?"; cat .tmp/origin-down.log; awk '/^[[:space:]]+at /{n++} END{print "stack-frame lines: " n+0}' .tmp/origin-down.log` — it prints `exit=3`, then `e2e-web: FAILED — the Hono origin is not ready` with the lines `service: Hono origin`, `url: http://127.0.0.1:14111` and `start command: bun packages/platform/src/index.ts`, then `specs run: 0 (playwright not invoked)`, and finally `stack-frame lines: 0` — a named preflight remedy, not a stack trace.   `exercises: WEB-009`
35. After the operator has pushed `main` to GitHub, run `gh run list --workflow e2e-web.yml --commit "$(git rev-parse main)" --limit 1 --json conclusion,headSha,url --jq '.[0] | "\(.conclusion) \(.headSha) \(.url)"'` — it prints `success`, the same sha that `git rev-parse main` prints, and the run URL. Then run `gh run view "$(gh run list --workflow e2e-web.yml --commit "$(git rev-parse main)" --limit 1 --json databaseId --jq '.[0].databaseId')" --json jobs --jq '.jobs[].steps[] | "\(.conclusion) \(.name)"'` — every line begins `success` except `skipped Upload Playwright artifacts on failure`, and the list includes `success Install Chromium and WebKit` and `success Run the cold-boot e2e suite`, proving the job installed browsers from cold and passed. If `gh run list` prints nothing because the push did not touch the workflow's paths, dispatch it first with `gh workflow run e2e-web.yml --ref main`. Before any push, the first command fails with `HTTP 404: workflow e2e-web.yml not found on the default branch`.   `exercises: WEB-009`

**Dark tasks:** none

## Tasks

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

## Load-bearing decisions

- **Token grammar — RETOKEN, do not widen.** Three seeded documents move to the existing grammar; the frozen comparator remains untouched.
- **Boundary modules — three-file split.** Keep pure token grammar, the server-only credential accessor, and origin orchestration separate.
- **Broken-image fallback is CSS.** Never add `onError` and taint the public tree with client JavaScript.
- **Use the existing `resolveAssetSrc`.** Pin its behavior; do not add a second rewrite pipeline.
- **No figure-ratio heuristic.** Publish-time asset metadata remains outside this sprint.

## Capability Coverage

- **CAP-EDGE-01:** shared document renders completely within a bounded latency; the 60-second cache-header pair covers the page and asset routes.
- **CAP-AUTH-02:** a stranger with no cookies gets the complete document, images included, having handed over no identity.
- **CAP-AUTH-05:** a hostile share token cannot make the Worker call a privileged origin path with the CF Access service token attached.

## Source Coverage

- `README.md`
- `00-overview.md`
- `01-scope.md`
- `03-functional-groups.md`
- `06-uc-read.md`: UC-READ-01
- `10-technical-requirements/04-api-design.md`
- `10-technical-requirements/06-external-dependencies.md`
- `10-technical-requirements/07-ui-infrastructure.md`
- `10-technical-requirements/08-technical-risks.md`
- `10-technical-requirements/09-capability-chains.md`
- `10-technical-requirements/10-routing.md`
- `10-technical-requirements/11-e2e-testing.md`
- `11-e2e-testing-criteria.md`

## Blocks

- Blocks: Sprints 02, 03, 04, 05, 06, 07
- Dependent on: None

## Task Detail Files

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
