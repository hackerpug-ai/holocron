---
sequence: 4
timeline: Phase 1
status: completed
planned_from_roadmap_sha: a75ff9f21962d7fae909d93aee4946668e6e490882deb03e43f7d4d055855bc1
planned_from_source_sha: d050be06bbf1431c6afe74f2ef52a982ab52b9d5
planned_at: 2026-09-08T15:45:35Z
---

# Sprint 04: A share link previews as a research write-up before it is opened

**Status:** Completed — goal: met (gate VERIFIED pass 18/18, 7/7 tasks landed)

**Proposed by:** `nextjs-planner` · `frontend-designer` · `shadcn-ai-elements-planner` · `cloudflare-workers-planner` — promoted from provisional by `/kb-sprint-tasks-plan` (all four lenses DELIVERED; merged to 7 tasks / 18 pts), authored against the codebase as it is now.

## Overview

Promoted from provisional by `/kb-sprint-tasks-plan`, authored against the codebase as it is now. The unfurl card is the first render of every shared document and, for a forwarded reader, frequently the only one. This sprint makes a pasted share link carry a real research write-up preview: a Satori-rendered 1200x630 composed card at `/d/[token]/opengraph-image` (hero contained, never cropped; dark in both themes), a complete derived OpenGraph + Twitter head on `/d/[token]`, and the platform seams the card depends on (`updatedAt` in the public ArticleDoc as the immutable cache key, and the two fixture titles the locked scenarios pin).

## Human Testing Gate

**Gate:** A crawler fetching the seeded share URL receives an `og:image` whose URL returns HTTP 200 with a content-type beginning `image/` and a non-zero body length.
**Entrypoint:** Raw HTTP against the public reader page — `curl` with a Slackbot user-agent to `/d/share-e2e-figures`, then `curl` of the `og:image` URL it advertises.
**Before (re-validated at promotion, observed 2026-09-08 by all four lenses):** A crawler fetching `http://127.0.0.1:8788/d/share-e2e-figures` gets a head with ZERO og/twitter tags — `packages/web/app/(public)/d/[token]/page.tsx` exports no `generateMetadata` (only the default page component plus its pure mappers) and `app/(public)/layout.tsx` sets only `viewport`; `packages/web/e2e/j-cold-forward.spec.ts` pins this red verbatim ("the raw HTML carries zero og:title meta elements"). No `opengraph-image` route exists anywhere under `packages/web/app`; `UnfurlCard.tsx` is the Tailwind/DOM pixel-review preview only (Satori ignores its classes). The renderer stack is present but unwired (next 16.3.3 pulls @vercel/og + satori + resvg-wasm into the lockfile; vinext 1.0.0-beta.8 claims next/og support — unproven here, gated by task). The origin ArticleDoc carries no `updatedAt` (`packages/platform/src/http/article.ts`), so nothing can key an immutable card URL. The locked scenarios' title literals are fiction against today's seed: `Edge Inference Cost Curves` is share-e2e-long's title (document 18, `seed-e2e.ts:212`) while share-e2e-figures serves `E2E Document 12 (ai-roi)` (`seed-e2e.ts:1019`), and `Usage-based billing rollout` exists nowhere in packages/platform/src. The gate is genuinely RED today.
**Demonstrates:** UC-READ-03

## Human Test Deliverable

**Test Steps:** *(18 — each runnable by a stranger verbatim)*

<!-- TESTING-GATE-START -->
- [ ] 1. From the repo root run `pnpm seed:e2e --json` — it exits 0, reports `"documents": 18` and `"seed_version": 17`, and lists the tokens share-e2e-figures, share-e2e-long and share-e2e-plain. In a second terminal start the origin with `bun packages/platform/src/index.ts`, and in a third run `pnpm --filter @holocron/web build:worker && pnpm --filter @holocron/web dev:worker`. EXPECT: `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:4111/article/share-e2e-figures` prints `200` and `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8788/d/share-e2e-figures` prints `200`.   `exercises: PLAT-011`
- [ ] 2. Run `psql "$DATABASE_URL" -tAc "SELECT title FROM documents WHERE share_token IN ('share-e2e-figures','share-e2e-plain') ORDER BY share_token"` — prints exactly two lines, `Edge Inference Cost Curves` then `Usage-based billing rollout`. Today it prints `E2E Document 12 (ai-roi)` and `E2E Document 11 (competitive-analysis)`.   `exercises: PLAT-011`
- [ ] 3. Run `curl -s -H 'Accept: application/json' http://127.0.0.1:4111/article/share-e2e-figures | jq -r '.updatedAt // "MISSING"'` — prints an ISO-8601 instant beginning `20`, never `MISSING` and never `null`. Today it prints `MISSING`, because the origin ArticleDoc projects no updatedAt.   `exercises: PLAT-010`
- [ ] 4. Prove the incumbent HTML branch stayed byte-frozen through that projection change: run `curl -s http://127.0.0.1:4111/article/e2e-share-token-00000000-0000-4000-8000-000000000001 | wc -c` — prints exactly `4026`, and `curl -s http://127.0.0.1:4111/article/e2e-share-token-00000000-0000-4000-8000-000000000001 | shasum -a 256 | cut -d' ' -f1` prints `8774761a66d76b01f8f38470a09a5781a1e7a9b88253847e10eef44d1e7912b9`, identical to the sha256 inside `packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json`.   `exercises: PLAT-010`
- [ ] 5. Run `curl -s -A 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)' http://127.0.0.1:8788/d/share-e2e-figures -o /tmp/fig-head.html` — then `grep -c 'property="og:' /tmp/fig-head.html` prints at least 5 (today it prints 0), `grep -o 'property="og:title" content="[^"]*"' /tmp/fig-head.html` prints `property="og:title" content="Edge Inference Cost Curves"`, and `grep -c 'property="og:title"' /tmp/fig-head.html` prints exactly `1`.   `exercises: READ03-001, PLAT-011`
- [ ] 6. Run `grep -o 'property="og:description" content="[^"]*"' /tmp/fig-head.html | sed 's/.*content="//;s/"$//' > /tmp/fig-desc.txt` — `grep -c 'This seeded article verifies' /tmp/fig-desc.txt` prints 1 and `awk '{print length}' /tmp/fig-desc.txt` prints a number from 60 to 200: the description is the document's real markdown-stripped opening prose, never the title string and never the site-wide placeholder. Then `grep -o 'name="twitter:card" content="[^"]*"' /tmp/fig-head.html` prints `name="twitter:card" content="summary_large_image"` and `grep -c -e 'name="twitter:title"' -e 'name="twitter:description"' /tmp/fig-head.html` prints 2.   `exercises: READ03-001`
- [ ] 7. Run `OG=$(grep -o 'property="og:image" content="[^"]*"' /tmp/fig-head.html | sed 's/.*content="//;s/"$//'); echo "$OG"` — it prints an absolute URL beginning `http://127.0.0.1:8788/d/share-e2e-figures/opengraph-image?v=` (the composed card URL, never a raw `/assets/` address; DECLARED DEVIATION: the locked scenario's absolute-https/docs.holocrnlib.com literal becomes observable at Sprint 06's PUBLIC_DOCS_ORIGIN cutover, per the sprint-03 precedent). Then run `curl -s -o /tmp/fig-card.png -w '%{http_code} %{content_type} %{size_download}' "$OG"` — it prints `200 image/png` followed by a byte count greater than 1000, and `file /tmp/fig-card.png` prints a line containing `PNG image data, 1200 x 630`. This is the sprint gate.   `exercises: READ03-004`
- [ ] 8. Run `grep -o 'property="og:url" content="[^"]*"' /tmp/fig-head.html` — it prints `property="og:url" content="http://127.0.0.1:8788/d/share-e2e-figures"`, and `grep -o '<link rel="canonical" href="[^"]*"' /tmp/fig-head.html` prints that same absolute URL. Then run `A=$(grep -o 'property="article:published_time" content="[^"]*"' /tmp/fig-head.html | sed 's/.*content="//;s/"$//'); B=$(curl -s http://127.0.0.1:8788/d/share-e2e-figures | grep -o '<time datetime="[^"]*"' | sed 's/.*datetime="//;s/"$//'); [ "$A" = "$B" ] && echo PUBLISHED-TIME-AGREES` — it prints `PUBLISHED-TIME-AGREES` (the og instant and the page's own <time> are one source, not two).   `exercises: READ03-001`
- [ ] 9. Prove the head is derived, not hardcoded: run `curl -s -A 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)' http://127.0.0.1:8788/d/mcp-00000000-0000-4000-8000-b0000000000a | grep -o 'property="og:title" content="[^"]*"'` — it prints `property="og:title" content="E2E Document 10 (libraries)"`, a DIFFERENT title for a different token; a site-wide default would repeat the figures document's title here.   `exercises: READ03-001`
- [ ] 10. Prove the card's hero is an asset the page itself serves, chosen by the same rewrite pass that emits the body img src: run `curl -s http://127.0.0.1:8788/d/share-e2e-figures | grep -o 'src="[^"]*assets/[^"]*"' | head -1` — it prints the page's first body-figure URL beginning `/d/share-e2e-figures/assets/`, and `curl -s -o /dev/null -w '%{http_code} %{content_type}' 'http://127.0.0.1:8788<d/<that-path>'` — it prints `200 image/png`. Then open `/tmp/fig-card.png` side by side with `http://127.0.0.1:8788/d/share-e2e-figures` in a browser — the chart contained on the card's right panel is the article's FIRST figure, complete and uncropped, never centre-cropped to fill.   `exercises: READ03-004, READ03-003`
- [ ] 11. Run `OG=$(curl -s -A 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)' http://127.0.0.1:8788/d/share-e2e-figures | grep -o 'property="og:image" content="[^"]*"' | sed 's/.*content="//;s/"$//'); curl -s -D - -o /dev/null "$OG" | grep -i -e '^cache-control:' -e '^cloudflare-cdn-cache-control:'` — it prints exactly `cache-control: public, max-age=86400, immutable` and `cloudflare-cdn-cache-control: max-age=86400`: the versioned card URL is immutable within its TTL because its ?v= key (documents.updated_at, maintained by a BEFORE UPDATE trigger — REDHAT CHG-001) changes whenever the document does, and the advertised TTL is bounded to 24h (REDHAT CHG-002) so a card cached while a document was live cannot serve for a year after revocation. Then `curl -s -D - -o /dev/null "$OG" | grep -ci -e '^set-cookie' -e '^vary'` — it prints 0: the unfurl image path is identity-free.   `exercises: READ03-004`
- [ ] 12. Cold cache for the image route, mirroring Sprint 02's step-27 procedure: stop the Worker, run `rm -rf packages/web/.wrangler/state`, restart it with `pnpm --filter @holocron/web dev:worker`, then run `OG=$(curl -s -A 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)' http://127.0.0.1:8788/d/share-e2e-figures | grep -o 'property="og:image" content="[^"]*"' | sed 's/.*content="//;s/"$//'); curl -si "$OG" | grep -i '^x-holocron-cache:'` — it prints `x-holocron-cache: MISS`. Immediately repeat the same curl — it prints `x-holocron-cache: HIT`, the negative control proving the MISS was a real cold-cache observation and not a header that always says MISS.   `exercises: READ03-004`
- [ ] 13. Open `/tmp/fig-card.png` in Preview — you see a 1200x630 card with a DARK background field (never white: a raster cannot read prefers-color-scheme), a 4px accent bar across the top, the title `Edge Inference Cost Curves` in light type on the LEFT within a 58% column, and on the RIGHT the document's first chart inside a thin facet frame with one cut corner — and no body-prose sentence rendered anywhere on the image (the description lives in the meta tags, not on the card).   `exercises: READ03-003, READ03-002`
- [ ] 14. Run `curl -s -A 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)' http://127.0.0.1:8788/d/share-e2e-plain -o /tmp/plain-head.html` — `grep -o 'property="og:title" content="[^"]*"' /tmp/plain-head.html` prints `property="og:title" content="Usage-based billing rollout"`, `grep -o 'property="og:description" content="[^"]*"' /tmp/plain-head.html | sed 's/.*content="//;s/"$//' | awk '{print length}'` prints at least 60, `grep -c 'property="og:description" content="Seeded e2e document #11' /tmp/plain-head.html` prints 1 (real prose, never the title repeated), and `grep -c 'alert(' /tmp/plain-head.html` prints 0 — the hostile-markdown corpus never reaches the head. Then `grep -c 'property="og:image"' /tmp/plain-head.html` prints exactly 1 (this sprint ships the designed no-hero composed card — the scenario's stronger exactly-1-resolving branch), and `curl -s http://127.0.0.1:8788/d/share-e2e-plain | grep -c '<img'` prints 0: the plain document still carries zero figures anywhere.   `exercises: READ03-001, PLAT-011`
- [ ] 15. Run `OGP=$(grep -o 'property="og:image" content="[^"]*"' /tmp/plain-head.html | sed 's/.*content="//;s/"$//'); curl -s -o /tmp/plain-card.png -w '%{http_code} %{content_type} %{size_download}' "$OGP"` — it prints `200 image/png` followed by a byte count greater than 1000, and `file /tmp/plain-card.png` prints a line containing `PNG image data, 1200 x 630` — never a 404, never an empty value. Then run `cmp -s /tmp/fig-card.png /tmp/plain-card.png || echo CARDS-DIFFER` — it prints `CARDS-DIFFER`: the variant is chosen per document, not one static site-wide image.   `exercises: READ03-004, READ03-003`
- [ ] 16. Open `/tmp/plain-card.png` in Preview — you see the no-hero composition: the same dark field and accent bar, the title `Usage-based billing rollout` spanning the full width in one large left-aligned block, NO right-hand image panel anywhere, and one very faint large facet glyph at roughly 8% opacity anchored bottom-right — a card worth clicking, not an error and not a blank.   `exercises: READ03-003, READ03-002`
- [ ] 17. Play back the locked core flow: `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-metadata.spec.ts --project=chromium --grep "UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata"` against the running Worker — it exits 0 and reports 1 passed, and its captured card bytes land under `.tmp/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/e2e-evidence/`. Before this sprint's tasks land, the identical command exits non-zero naming the absent og metadata (that red capture is the flow's red_proof).   `exercises: READ03-005`
- [ ] 18. Play back the locked edge flow: `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts --project=chromium --grep "UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking"` against the running Worker — it exits 0 and reports 1 passed, with its head capture landing under the same evidence tree; the pre-implementation run fails on the absent og:title for the plain document (that log is the red_proof).   `exercises: READ03-005`

<!-- TESTING-GATE-END -->

**Dark tasks:** none

## Tasks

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

## Source Coverage

- `06-uc-read` (UC-READ-03) · `10-technical-requirements/07-ui-infrastructure` · `11-e2e-testing-criteria` (T-READ-013)

## Capability Coverage

- **CAP-EDGE-01**: the unfurl path is ungated and edge-cacheable — the image route never enters proxy.ts's matcher (route-owned headers exactly like the sibling asset route), and the versioned card URL is immutable while the page keeps its 60s revocation posture.

## Blocks

- Blocks: — · Dependent on: Sprint 01

## Promotion Notes (carried from the four-lens merge)

- **Sketch band was ~4 items · ~8–13 pts; the real decomposition is 7 tasks · 18 pts** — the +5 over the band is the two platform enablers the sketch did not name: `PLAT-010` (project `updatedAt` through the origin ArticleDoc — the PRD's "cached immutably keyed on token + updatedAt" is unimplementable without it) and `PLAT-011` (the two fixture retitles the locked scenarios pin). Name the drift, don't hide it.
- **Seed-literal conflict, resolved by retitle**: two lenses (`shadcn-ai-elements-planner`, `cloudflare-workers-planner`) proposed retitling documents 11/12 to the scenario literals; two (`nextjs-planner`, `frontend-designer`) proposed asserting the real seeded titles under DECLARED DEVIATIONs. Retitle won: it is the narrowest change that makes the locked `must_observe` literals literally observable, is title-only (bodies byte-identical — the golden corpus pins content, not titles, verified by grep), and eliminates a deviation class. Recorded dissent: `frontend-designer` warned about landed-pin breakage; refuted by two lenses with evidence (the golden corpus and canonical-fixture contract digest content only). Documents 12 and 18 now share the title `Edge Inference Cost Curves` — no test pins either document's old generated title.
- **Rejected as scope creep**: the 800-word expansion of document 11's body (one lens) — the edge scenario's `must_observe` needs only og:description ≥ 60 chars of real prose, which the existing 80-char opening line already satisfies; a body change would churn the golden corpus for nothing.
- **DECLARED DEVIATION that remains**: the locked scenarios' `absolute https` / `docs.holocrnlib.com` og:image and og:url literals are unobservable at the harness origin `http://127.0.0.1:8788` until Sprint 06's `PUBLIC_DOCS_ORIGIN` cutover — the identical ruling Sprint 03's deep-link flow recorded. Both flow descs carry it; `.spec/scenarios/UC-READ-03/` is NOT edited.
- **Top risk**: `next/og` ImageResponse under vinext 1.0.0-beta.8 on workerd is claimed supported (README) but unproven in this repo. READ03-004 gates on `npx vinext check` first and pre-authorizes the fallback (direct `@vercel/og` import — 0.8.6 + satori 0.16.0 + @resvg/resvg-wasm 2.4.0 already in the lockfile), possibly with a wrangler compat flag.
- **Built but deliberately ungated this sprint**: the withdrawn-neutral card variant and the robots:noindex withdrawn head (READ03-003/READ03-004 ship the branch shape). Their locked scenarios sit behind the holdout wall and their dedicated proof belongs to Sprint 05 (UC-READ-05).
- The four release-tier human gates `T-READ-011/012/014` (real Slack/iMessage/mail paste; the no-context reviewer; the operator's no-metadata flow) are NOT sprint gates — only `T-READ-013` (api-contract) is automated here.

## Task Detail Files

Generated by `/kb-sprint-tasks-plan` on 2026-09-08T17:42:27Z

- PLAT-010-project-documentsupdatedat-through-the-origin-articledoc-jso.md
- PLAT-011-retitle-the-two-unfurl-fixtures-to-the-locked-scenarios-lite.md
- READ03-001-the-unfurl-head-generatemetadata-on-dtoken-plus-one-pure-der.md
- READ03-002-the-og-cards-resolved-token-bridge-design-tokens-as-satori-r.md
- READ03-003-the-1200x630-inline-style-satori-composition-hero-contain-no.md
- READ03-004-the-dtokenopengraph-image-route-handler-imageresponse-under.md
- READ03-005-the-sprint-04-e2e-lane-one-red-first-spec-per-locked-flow-un.md

## Automated Functional Coverage

| Flow ID | Kind | Gate step(s) | Owner task/AC | Test file/function | Replay |
|---|---|---|---|---|---|
| UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata | core | 1,2,3,4,5,6,7,8,9,10,11,12,13,17 | READ03-005/AC-1 | packages/web/e2e/sprint-04/opengraph-metadata.spec.ts :: UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata | task |
| UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking | edge | 1,2,14,15,16,18 | READ03-005/AC-2 | packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts :: UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking | task |
| UC-READ-03/the-card-route-and-head-lanes-hold-what-the-flow-projection-cannot-observe | core | 3,11,12 | READ03-004/READ03-001 (REDHAT CHG-003) | packages/web/e2e/sprint-04/unfurl-head.spec.ts + packages/web/e2e/sprint-04/opengraph-image-route.spec.ts | task |

*(projection only — `human-flows.json` plus the Requirement Contracts remain authoritative; [5.7] proved they match before this table was written.)*
