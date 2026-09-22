---
sprint: 2
sequence: 2
slug: the-public-page-follows-the-reader-s-own-colour-scheme
timeline: Phase 1
status: accepted
fidelity: committed
prd: .spec/prds/web-client/README.md
roadmap: .spec/prds/web-client/ROADMAP.md
planned_from_roadmap_sha: 6ab2a10c7feeb1b803d610e8549b2c94da59c562e7d655b4ab9a3b12a3b8c3c0
planned_from_source_sha: 33112a31e88458e1c5afaf801848115fdd68d4a3
source_kind: git-head
planned_at: 2026-09-03T20:50:14Z
planned_by: kb-sprint-tasks-plan v4.9 (promotion)
proposed_by: nextjs-planner + frontend-designer + mastra-planner + cloudflare-workers-planner
task_count: 13
points_total: 55
---

# Sprint 02: The public page follows the reader's own colour scheme

**Status:** ✅ Accepted (2026-09-06 — gate verified 36/36; 15/15 tasks completed)
> Progress: 15/15 tasks completed · updated 2026-09-06T09:22:08Z · `frontend-designer` · `mastra-planner` · `cloudflare-workers-planner` — promoted from provisional on 2026-09-03 against the codebase as it is today.

## Overview

Prove that a stranger opening a shared document on a phone in light mode gets a light page. The
roadmap framed this as repairing colour-scheme handling. Promotion found the opposite: the colour
cascade is very likely already correct, and what is actually red is that the document the gate names
does not exist, the title is rendered nowhere, the reading measure sits exactly on its floor, the
provenance band overflows its own ceiling, and no element on the public page could be measured
against the contract at all. This sprint seeds the fixture, wires two dropped fields, closes four
measured presentation defects, and locks the contract with governed end-to-end proof.

## Human Testing Gate

**Gate:** A stranger opening the seeded long document at 390x844 with the operating system set to light mode gets a visibly light page — white background, dark text — with no dark treatment anywhere on it.

**Entrypoint:** The public reader page `/d/share-e2e-long` opened in a phone-sized browser (390x844) with `prefers-color-scheme: light`, no login.

**Before (RED at sprint start, re-validated at promotion):** `share-e2e-long` does not exist — `share_token LIKE 'share-e2e%'` returns exactly two rows, so the gate URL 404s. `documents.published_at` is null on all 17 seeded rows and is never projected by `selectPublicArticle`, so the reader renders whatever date the seed last ran. `documents.title` is returned by the origin and discarded by the web package: `PublicReaderScreenProps` has no title field and the title is rendered nowhere on the public page. Measured in real WebKit at 390x844, body prose renders a maximum of 45 characters per line against a 45-75 window — exactly on the floor — and the provenance band's content is 71px inside its 64px ceiling because the raw ISO instant wraps. `--paper-ink-muted` computes to 6.22:1 on white, below the 7:1 bar, and it is the token painting the publisher and the date. No `color-scheme` is declared anywhere in `packages/web`. Prose anchors inherit the browser's default link blue. The token-drift test `tokens.css` claims exists does not, and 1 of 97 properties drifts today. `.spec/e2e-policy/` did not exist. And `.reading-column`, the element every lens first chose as the light-state oracle, paints nothing — so there was no element on the page against which the contract could be measured.

**Demonstrates:** UC-READ-02

## Human Test Deliverable

A stranger can seed the long-form document, cold-boot the worker, and confirm on a phone-sized
light-mode browser that the page is light, legible at a comfortable measure, correctly dated,
served from a genuinely cold edge cache as server-rendered text, and asks nothing of the reader.

### Test Steps

<!-- TESTING-GATE-START -->
- [ ] 1. With Postgres running and `DATABASE_URL` pointing at a non-production database, run `pnpm seed:e2e --json` from the repo root — the JSON report contains `"documents": 18` and `"document_assets": 3`.   `exercises: PLAT-005`
- [ ] 2. Run `psql "$DATABASE_URL" -c "SELECT share_token FROM documents WHERE share_token LIKE 'share-e2e%' ORDER BY 1"` — prints exactly three rows, in this order: `share-e2e-figures`, `share-e2e-long`, `share-e2e-plain`. This deliberately supersedes Sprint 01 gate step 3, which pinned exactly two.   `exercises: PLAT-005`
- [ ] 3. Run `psql "$DATABASE_URL" -tAc "SELECT (published_at IS NULL) AND (date IS NULL) FROM documents WHERE share_token = 'e2e-share-token-00000000-0000-4000-8000-000000000001'"` — prints `t`, confirming the mk6 cutover gate's frozen comparator row gained no field values.   `exercises: PLAT-005`
- [ ] 4. Run `psql "$DATABASE_URL" -tAc "SELECT title, published_at::date FROM documents WHERE share_token = 'share-e2e-long'"` — prints `Edge Inference Cost Curves|2026-03-12` on one line.   `exercises: PLAT-005`
- [ ] 5. Run `psql "$DATABASE_URL" -tAc "SELECT array_length(regexp_split_to_array(trim(content), '\s+'), 1) >= 4200, (SELECT count(*) FROM regexp_matches(content, '^# ', 'gn')), (SELECT count(*) FROM regexp_matches(content, '^## ', 'gn')) FROM documents WHERE share_token = 'share-e2e-long'"` — prints `t|0|14`: at least 4,200 words, zero markdown h1 headings, and exactly 14 `##` headings.   `exercises: PLAT-005`
- [ ] 6. Run `psql "$DATABASE_URL" -tAc "SELECT content LIKE '%Batch size above 32 stops improving throughput on the smaller node%' FROM documents WHERE share_token = 'share-e2e-long'"` — prints `t`.   `exercises: PLAT-005`
- [ ] 7. Run `psql "$DATABASE_URL" -tAc "SELECT c.source_url, d.content LIKE '%(' || c.source_url || ')%' FROM citations c JOIN documents d ON d.id = c.document_id WHERE d.share_token = 'share-e2e-long'"` — prints exactly one line ending in `|t`, proving a real citation row exists and the seeded body links to that exact source_url.   `exercises: PLAT-005`
- [ ] 8. Start the origin with `HOLO_ORIGIN_REQUEST_LOG=1 bun packages/platform/src/index.ts`, then run `curl -s -H 'Accept: application/json' http://127.0.0.1:4111/article/share-e2e-long | jq -r '[.title, .publishedAt] | @tsv'` — prints `Edge Inference Cost Curves` and `2026-03-12T12:00:00.000Z` separated by a tab. Before this sprint the second value is `null`, because `published_at` is never projected. (AMEND: the approved seed writes the TZ-safe noon-UTC instant — `2026-03-12T12:00:00.000Z`, documented at seed-e2e.ts:196-198 and approved in PLAT-005 cycle-2 review — because the original midnight literal renders `2026-03-11` in this gate environment's timezone and contradicts step 4's expected date.)   `exercises: PLAT-006, PLAT-005`
- [ ] 9. Prove the incumbent HTML branch is byte-frozen: run `curl -s http://127.0.0.1:4111/article/e2e-share-token-00000000-0000-4000-8000-000000000001 | wc -c` — prints 4026, the exact byteLength pinned in `packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json`.   `exercises: PLAT-006`
- [ ] 10. Run `pnpm --filter @holocron/web build:worker`, then `pnpm --filter @holocron/web dev:worker`, and in a second shell run `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8788/d/share-e2e-long` — prints 200. Today prints 404.   `exercises: PLAT-005`
- [ ] 11. Set your operating system to Light Appearance (macOS: System Settings > Appearance > Light). Open Chrome, press Cmd-Option-I, click the device-toolbar icon, set a custom size of 390 x 844, and load `http://127.0.0.1:8788/d/share-e2e-long` in a fresh private window with no login. Without scrolling you can read a white page with dark text carrying the title `Edge Inference Cost Curves`, the publisher line `Shared from Holocron`, and the date `12 March 2026`, followed by at least three lines of the article's own prose. Nothing on the page is dark-panelled, and no sign-in prompt, cookie banner or modal appears.   `exercises: PLAT-005, DESIGN-005, DESIGN-006, READ02-002`
- [ ] 12. In that page's DevTools console run `const b=document.querySelector('[data-provenance-band]'); const r=b.getBoundingClientRect(); [Math.round(r.bottom), +(r.bottom/window.innerHeight*100).toFixed(1)]` — prints two numbers, the first at most 211 and the second at most 25.0 (expected approximately `[96, 11.4]`).   `exercises: DESIGN-006`
- [ ] 13. In the same console run `const b=document.querySelector('[data-provenance-band]'); [b.scrollHeight <= Math.ceil(b.getBoundingClientRect().height)]` — prints `[true]`. Run the same snippet against `http://127.0.0.1:8788/d/share-e2e-figures` today and it prints `[false]`: 71px of content inside a 64px box, the raw ISO date wrapping past the closing rule.   `exercises: DESIGN-006, DESIGN-005`
- [ ] 14. In the same console run `const t=document.querySelector('[data-provenance-band] time'); [document.querySelectorAll('h1').length, t.textContent, t.getAttribute('datetime')]` — prints `[1, "12 March 2026", "2026-03-12T12:00:00.000Z"]`. Exactly one h1, the visible date in absolute human form, the machine value untouched, and neither containing `undefined`, `Invalid Date`, or a `T`-separated timestamp in the visible text. It must not read `11 March 2026`.   `exercises: DESIGN-006, READ02-002`
- [ ] 15. In the same console measure the MAXIMUM characters on a full line of body prose — not the average, which is a different and much lower number. Paste `const p=[...document.querySelectorAll('.typeset p')].find(e=>e.textContent.length>300); const n=p.firstChild, r=document.createRange(); let L=[],s=0,t=null; for(let i=0;i<n.length;i++){r.setStart(n,i);r.setEnd(n,i+1);const y=Math.round(r.getBoundingClientRect().top); if(t===null)t=y; if(y!==t){L.push(i-s);s=i;t=y;}} L=L.slice(0,-1); ['min',Math.min(...L),'MAX',Math.max(...L),'avg',+(L.reduce((a,c)=>a+c,0)/L.length).toFixed(1)]` — the value printed after `MAX` is between 45 and 75 inclusive, and should be at least 48. The average will print around 43-44 and that is expected and correct. Today the same snippet prints a MAX of 45, exactly on the floor.   `exercises: DESIGN-005, DESIGN-007`
- [ ] 16. In the same console run `[document.documentElement.scrollWidth <= document.documentElement.clientWidth, getComputedStyle(document.documentElement).colorScheme]` — prints `[true, "light"]`. Today the second value prints `"normal"`.   `exercises: DESIGN-005, READ02-004`
- [ ] 17. In the same console verify the oracle element paints before measuring anything from it: `const el=document.querySelector('[data-public-surface]'); [el !== null, getComputedStyle(el).backgroundColor]` — prints `[true, "rgb(255, 255, 255)"]`. It must NOT print `rgba(0, 0, 0, 0)`: a transparent value means every luminance and contrast number below would silently be computed against black.   `exercises: READ02-004, DESIGN-008`
- [ ] 18. In the same console measure every painted surface. Paste `const lin=c=>{c/=255;return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4}; const L=s=>{const m=s.match(/[\d.]+/g).map(Number); if(m.length>3&&m[3]===0) throw new Error('transparent, not a surface: '+s); return 0.2126*lin(m[0])+0.7152*lin(m[1])+0.0722*lin(m[2])}; const surf=document.querySelector('[data-public-surface]'); const els=[surf,...surf.querySelectorAll('*')].filter(e=>{const c=getComputedStyle(e).backgroundColor; const r=e.getBoundingClientRect(); return !/rgba\(0, 0, 0, 0\)|transparent/.test(c) && r.width>2 && r.height>2}); [els.length, +Math.min(...els.map(e=>L(getComputedStyle(e).backgroundColor))).toFixed(3)]` — prints a non-zero element count and a minimum background luminance of at least 0.850.   `exercises: DESIGN-008`
- [ ] 19. In the same console scan the whole page for any value from the dark palette. Paste `const F=['rgb(10, 14, 20)','rgb(17, 24, 32)','rgb(21, 28, 38)','rgb(30, 42, 59)','rgb(33, 44, 60)','rgb(20, 28, 38)','rgb(85, 107, 133)','rgb(232, 228, 222)','rgb(237, 234, 228)','rgb(166, 174, 188)','rgb(159, 173, 192)','rgb(127, 220, 211)','rgb(79, 209, 197)','rgb(58, 50, 19)','rgb(248, 113, 113)','rgb(52, 211, 153)','rgb(251, 191, 36)']; const P=['color','backgroundColor','borderTopColor','borderBottomColor','borderLeftColor','borderRightColor','outlineColor','fill']; [...document.querySelectorAll('*')].flatMap(e=>{const s=getComputedStyle(e); return P.filter(p=>F.includes(s[p])).map(p=>e.tagName+'.'+p)})` — prints an empty array `[]`. Any entry names the exact element and property still painting a dark-palette value on a light page.   `exercises: DESIGN-008, DESIGN-005`
- [ ] 20. In the same console check the reading ink, the band ink and the prose-link ink against the surface that actually paints. Paste `const lin=c=>{c/=255;return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4}; const L=s=>{const m=s.match(/[\d.]+/g).map(Number); if(m.length>3&&m[3]===0) throw new Error('transparent, not a surface: '+s); return 0.2126*lin(m[0])+0.7152*lin(m[1])+0.0722*lin(m[2])}; const cr=(a,b)=>+((Math.max(a,b)+0.05)/(Math.min(a,b)+0.05)).toFixed(2); const bg=L(getComputedStyle(document.querySelector('[data-public-surface]')).backgroundColor); const ink=L(getComputedStyle(document.querySelector('.typeset p')).color); const band=L(getComputedStyle(document.querySelector('[data-provenance-band] time')).color); [cr(bg,ink), cr(bg,band), getComputedStyle(document.querySelector('.typeset p a')).color]` — prints a body ratio of at least 7 (expected approximately 17.96), a band ratio of at least 7 (expected approximately 7.47), and the link colour `rgb(11, 95, 90)`. Today the band ratio is 6.22 and the link prints `rgb(0, 0, 238)`.   `exercises: DESIGN-005, DESIGN-006, DESIGN-008`
- [ ] 21. In DevTools open the Rendering panel (Cmd-Shift-P, type `Show Rendering`), set `Emulate CSS media feature prefers-color-scheme` to `dark`, and in the console paste `const root=getComputedStyle(document.documentElement); const d=document.createElement('div'); d.className='dark'; document.body.append(d); const p=getComputedStyle(d); const names=[...new Set([...document.styleSheets].flatMap(s=>{try{return [...s.cssRules]}catch{return[]}}).flatMap(r=>r.style?[...r.style].filter(n=>n.startsWith('--')):[]))]; const norm=v=>v.trim().replace(/\s+/g,' '); const drift=names.filter(n=>norm(root.getPropertyValue(n))!==norm(p.getPropertyValue(n))); [names.length, drift.length, drift]` — prints a token count near 97, a drift count of `0`, and an empty array. Today it prints a drift count of `1` naming `--facet-line`.   `exercises: DESIGN-008, DESIGN-005`
- [ ] 22. Still with prefers-color-scheme emulated as `dark`, hard-reload the page — it is now visibly dark and `getComputedStyle(document.querySelector('[data-public-surface]')).backgroundColor` prints `rgb(10, 14, 20)`. This is the control proving the page FOLLOWS the operating system rather than being hardcoded light.   `exercises: READ02-006`
- [ ] 23. Set the same Rendering emulation to `no-preference` and reload — the page is light again and the same expression prints `rgb(255, 255, 255)`.   `exercises: READ02-006`
- [ ] 24. Set the emulation back to `light`. In the console run `localStorage.setItem('theme','dark')`, then load `http://127.0.0.1:8788/d/share-e2e-long?theme=dark` in the same window — the response is 200 and the page is still visibly light, with `getComputedStyle(document.querySelector('[data-public-surface]')).backgroundColor` still printing `rgb(255, 255, 255)`. Clear it afterwards with `localStorage.removeItem('theme')`.   `exercises: READ02-006`
- [ ] 25. On the public page run `document.querySelector('meta[name="color-scheme"]').content` — prints `light dark`. Then open any page under `/library` in the same window and run the same expression — it returns null there, confirming the declaration is scoped to the public tree and does not leak into the dark-locked operator shell.   `exercises: READ02-004`
- [ ] 26. Open `http://127.0.0.1:8788/d/share-e2e-neverminted` in the same light-mode window — the withdrawn page renders, and `getComputedStyle(document.querySelector('[data-public-surface]')).backgroundColor` prints `rgb(255, 255, 255)` there too, confirming the oracle hook covers every public state and not only the document state.   `exercises: READ02-004`
- [ ] 27. Cold cache. Stop the Worker, run `rm -rf packages/web/.wrangler/state`, run `: > packages/platform/.origin-request-log.jsonl`, restart the Worker with `pnpm --filter @holocron/web dev:worker`, then in a second shell run `curl -si http://127.0.0.1:8788/d/share-e2e-long | grep -i '^x-holocron-cache:'` — prints `x-holocron-cache: MISS`, and `grep -c 'share-e2e-long' packages/platform/.origin-request-log.jsonl` prints 1. Two independent witnesses agree the edge cache held 0 entries for that token at request time.   `exercises: EDGE-001, PLAT-006`
- [ ] 28. Negative control for the previous step. Immediately run `curl -si http://127.0.0.1:8788/d/share-e2e-long | grep -i '^x-holocron-cache:'` — prints `x-holocron-cache: HIT`, and `grep -c 'share-e2e-long' packages/platform/.origin-request-log.jsonl` still prints 1. The second request was served from the edge cache without touching the origin, which is what makes the previous step's MISS a proof of coldness rather than a header that always says MISS.   `exercises: EDGE-001, EDGE-003`
- [ ] 29. Run `curl -si http://127.0.0.1:8788/d/share-e2e-long | grep -ci -e '^set-cookie' -e '^location' -e '^vary'` — prints 0, so the document response sets no cookie, redirects nowhere, and carries no Vary. Then `curl -s http://127.0.0.1:8788/d/share-e2e-long | grep -c 'Batch size above 32'` — prints at least 1, proving the prose is in the first server response with zero JavaScript executed.   `exercises: EDGE-001, EDGE-003`
- [ ] 30. Restart the Worker to return to a cold cache, then open a fresh Chrome incognito window, open DevTools, set the Network tab's throttling dropdown to `Fast 3G`, start a Performance panel recording, and load `http://127.0.0.1:8788/d/share-e2e-long`. In the recorded filmstrip, the first frame that shows anything shows document text; no frame anywhere shows a spinner, a skeleton block or a shimmer; and the FCP marker in the Timings track lands on a paragraph of the document body.   `exercises: EDGE-003`
- [ ] 31. On the page still open from the previous step, open the DevTools console and run `document.querySelectorAll('[role=dialog], [class*=skeleton], [class*=shimmer], [class*=spinner]').length` — prints 0; then run `document.cookie` — prints an empty string.   `exercises: EDGE-003`
- [ ] 32. Back on `http://127.0.0.1:8788/d/share-e2e-long`, run `[...document.querySelectorAll('a')].filter(a=>/sign ?in/i.test(a.textContent)).length` and `document.querySelectorAll('[role=dialog]').length` — both print 0, and no cookie banner or install interstitial is visible anywhere on the page.   `exercises: DESIGN-007`
- [ ] 33. Fetch the page with no JavaScript at all: `curl -s http://127.0.0.1:8788/d/share-e2e-long | grep -c 'Edge Inference Cost Curves'` — prints at least 1, proving the title read from Postgres is present in the first server response rather than assembled on the client.   `exercises: READ02-002`
- [ ] 34. Run `pnpm --filter @holocron/web exec playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep "journeys/j-cold-forward"` against the Worker — it runs, reaches the unfurl assertion, and fails there naming UC-READ-03 as the unbuilt dependency. Then run `pnpm exec playwright test --list` with cwd `packages/web` — the listing names exactly two projects, `chromium` and `webkit`, and no third. Finally run `pnpm e2e:web` from the repo root — its summary reports 0 failed and 0 skipped, proving the deliberately red journey is excluded at collection rather than skipped at runtime.   `exercises: READ02-010`
- [ ] 35. Open `http://127.0.0.1:8788/d/share-e2e-figures` in the same light-mode private window — it is still visibly light with all five figures rendered, confirming this sprint did not regress the Sprint 01 reference document.   `exercises: READ02-006`
- [ ] 36. Prove the governed policies bite rather than pass everything. Run `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/public-reader-first-screen.spec.ts --policy .spec/e2e-policy/surface.json --governed` — prints `surface_ok=true` and exits 0. Then run `python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/public-reader-first-screen.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` — prints `coldboot_ok=true` and exits 0.   `exercises: DESIGN-005, DESIGN-007`
<!-- TESTING-GATE-END -->

## Tasks

| ID | Title | Agent | Points | Wave | Proposed by | Status |
|---|---|---|---|---|---|---|
| DESIGN-005 | The public reader's colour-scheme state contract: declare color-scheme, give prose links and the bound title their ink, lift the band's contrast, and buy back the phone measure | `frontend-designer` | 5 | A | `frontend-designer` | ✅ Completed |
| EDGE-001 | Stamp x-holocron-cache: HIT | MISS on the public document response | `cloudflare-workers-implementer` | 2 | A | ✅ Completed |
| PLAT-005 | Seed share-e2e-long from a committed long-form Markdown fixture, with a real publication date and a real citation row | `mastra-implementer` | 8 | A | `mastra-planner` | ✅ Completed |
| PLAT-006 | Project publishedAt through the origin ArticleDoc JSON, with articleHtml() byte-frozen | `mastra-implementer` | 2 | A | `mastra-planner` | ✅ Completed |
| READ02-004 | Give the public surface a stable colour oracle, and declare color-scheme on the public tree only | `nextjs-implementer` | 2 | A | `nextjs-planner` | ✅ Completed |
| READ02-011 | Pin the .dark / prefers-color-scheme parity the tokens file claims but never checked | `frontend-designer` | 2 | A | `nextjs-planner` | ✅ Completed |
| FIX-WEB-VITEST-CONFIG | Give packages/web a vitest config so its unit tests can actually run (orchestrator follow-up from READ02-011 cycle 1) | `nextjs-implementer` | 1 | A | `nextjs-reviewer` findings | ✅ Completed |
| FIX-WEB-E2E-GREEN-SUITE | Restore the web e2e green suite to 0 failed / 0 skipped after Sprint 02's landing (orchestrator follow-up from READ02-010 cycle 1) | `nextjs-implementer` | 3 | D | `nextjs-reviewer` findings | ✅ Completed |
| DESIGN-006 | Provenance band: a token-owned ceiling, a product-owned selector, and the absolute date rendered without losing the machine instant | `frontend-designer` | 3 | B | `frontend-designer` | ✅ Completed |
| EDGE-003 | First paint on a genuinely cold edge cache is server-rendered text with no identity asked | `cloudflare-workers-implementer` | 5 | B | `cloudflare-workers-planner` | ✅ Completed |
| READ02-002 | Wire the two dropped fields: render documents.title as the page h1, and project published_at through the origin UTC-pinned | `nextjs-implementer` | 3 | B | `nextjs-planner` | ✅ Completed |
| READ02-006 | The multi-emulation colour-scheme spec: light, dark, no-preference, and planted dark hints | `nextjs-implementer` | 5 | B | `nextjs-planner` | ✅ Completed |
| DESIGN-007 | The cold reader's first screen at 390x844: geometry, typography, and nothing asked of the reader | `frontend-designer` | 8 | C | `frontend-designer` | ✅ Completed |
| DESIGN-008 | The measurable light contract and the token-drift contract, both proved against the shipped stylesheet in a real browser | `frontend-designer` | 5 | C | `frontend-designer` | ✅ Completed |
| READ02-010 | Own journeys/j-cold-forward as a genuinely-red post-integration proof, excluded from the green suite by one harness flag | `nextjs-implementer` | 5 | D | `nextjs-planner` | ✅ Completed |

**Waves:** A(21 pts) → B(16 pts) → C(13 pts) → D(5 pts)
**Dark tasks:** READ02-011 (2 pts), READ02-010 (5 pts) — 7 of 55 points, 12%

## Source Coverage

`06-uc-read` (UC-READ-02) · `10-technical-requirements/07-ui-infrastructure` · `11-e2e-testing-criteria`

## Capability Coverage

- **CAP-AUTH-02**: the no-identity contract holds on a phone in light mode

## Blocks

- Blocks: Sprint 03 · Depends on: Sprint 01 (Accepted)

## Automated Functional Coverage

Projection only. `human-flows.json` and the per-task Requirement Contracts are authoritative.

| Flow ID | Kind | Gate step(s) | Owner | Test file :: function | Replay |
|---|---|---|---|---|---|
| `UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen` | core | 1–36 | DESIGN-007/AC-1 | `packages/web/e2e/public-reader-first-screen.spec.ts` :: `UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen` | task |
| `UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader` | edge | 8–31 | EDGE-003/AC-1 | `packages/web/e2e/first-paint-cold-cache.spec.ts` :: `UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader` | task |
| `journeys/j-cold-forward` | journey | 34 | READ02-010 | `packages/web/e2e/j-cold-forward.spec.ts` :: `journeys/j-cold-forward` | post-integration |

## Task Detail Files

Generated by `/kb-sprint-tasks-plan` on 2026-09-04T00:41:06Z

- [DESIGN-005-the-public-reader-s-colour-scheme-state-contract-declare-color-scheme-give-prose.md](./DESIGN-005-the-public-reader-s-colour-scheme-state-contract-declare-color-scheme-give-prose.md)
- [DESIGN-006-provenance-band-a-token-owned-ceiling-a-product-owned-selector-and-the-absolute.md](./DESIGN-006-provenance-band-a-token-owned-ceiling-a-product-owned-selector-and-the-absolute.md)
- [DESIGN-007-the-cold-reader-s-first-screen-at-390x844-geometry-typography-and-nothing-asked.md](./DESIGN-007-the-cold-reader-s-first-screen-at-390x844-geometry-typography-and-nothing-asked.md)
- [DESIGN-008-the-measurable-light-contract-and-the-token-drift-contract-both-proved-against-t.md](./DESIGN-008-the-measurable-light-contract-and-the-token-drift-contract-both-proved-against-t.md)
- [EDGE-001-stamp-x-holocron-cache-hit-miss-on-the-public-document-response.md](./EDGE-001-stamp-x-holocron-cache-hit-miss-on-the-public-document-response.md)
- [EDGE-003-first-paint-on-a-genuinely-cold-edge-cache-is-server-rendered-text-with-no-ident.md](./EDGE-003-first-paint-on-a-genuinely-cold-edge-cache-is-server-rendered-text-with-no-ident.md)
- [PLAT-005-seed-share-e2e-long-from-a-committed-long-form-markdown-fixture-with-a-real-publ.md](./PLAT-005-seed-share-e2e-long-from-a-committed-long-form-markdown-fixture-with-a-real-publ.md)
- [PLAT-006-project-publishedat-through-the-origin-articledoc-json-with-articlehtml-byte-fro.md](./PLAT-006-project-publishedat-through-the-origin-articledoc-json-with-articlehtml-byte-fro.md)
- [READ02-002-wire-the-two-dropped-fields-render-documents-title-as-the-page-h1-and-project-pu.md](./READ02-002-wire-the-two-dropped-fields-render-documents-title-as-the-page-h1-and-project-pu.md)
- [READ02-004-give-the-public-surface-a-stable-colour-oracle-and-declare-color-scheme-on-the-p.md](./READ02-004-give-the-public-surface-a-stable-colour-oracle-and-declare-color-scheme-on-the-p.md)
- [READ02-006-the-multi-emulation-colour-scheme-spec-light-dark-no-preference-and-planted-dark.md](./READ02-006-the-multi-emulation-colour-scheme-spec-light-dark-no-preference-and-planted-dark.md)
- [READ02-010-own-journeys-j-cold-forward-as-a-genuinely-red-post-integration-proof-excluded-f.md](./READ02-010-own-journeys-j-cold-forward-as-a-genuinely-red-post-integration-proof-excluded-f.md)
- [READ02-011-pin-the-dark-prefers-color-scheme-parity-the-tokens-file-claims-but-never-checke.md](./READ02-011-pin-the-dark-prefers-color-scheme-parity-the-tokens-file-claims-but-never-checke.md)
