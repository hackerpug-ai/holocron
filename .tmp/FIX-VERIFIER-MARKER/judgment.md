# FIX-VERIFIER-MARKER — judgment on the REGATE-002-R2 re-run (fixed minted-tokens marker)

## What changed
`packages/web/scripts/verify-share-token-boundary.mjs --case minted-tokens` no longer greps the
Worker body for the origin `<title>`. Per token it now:
1. fetches the token's origin article JSON in-harness (`GET /article/:token`, `Accept:
   application/json` — the same content-negotiated endpoint the Worker itself consumes, PLAT-003);
2. asserts the Worker body carries that origin content: every non-empty content line is split into
   checkable fragments (whole line; image lines split into alt / title-minus-layout-markers /
   asset-id) and each fragment must appear in the Worker body verbatim (bytes), in the rendered
   HTML text, or in the escape-decoded RSC text — one shared normalizer applied to both sides;
3. keeps doc-12's title check on the origin side: the figures document's HTML representation must
   still serve `<title>`, and it must equal the JSON `title` of the same origin document
   (cross-representation identity). Logged as `figures title check (doc-12): "…"`.

`assertRealWorkerResponse` lost its marker parameter (the title-grep vehicle); stub/static/empty
detection unchanged. Cases 2–4 code paths untouched (regression-checked).

## Why doc-12's title check moved to the origin side (the one interpretation call)
The task said "Keep doc-12's title check". At REGATE-002 time that check passed because doc-12's
DB content embedded its title as the first markdown h1. Since then the fixture was re-seeded
(DOC-02/PLAT-002): doc-12's content now begins `# E2E Markdown Reading Fixture`, and the
JSON-branch reader (`publicReaderProps`) maps NO title prop — measured empirically, the live
Worker body for `/d/share-e2e-figures` contains `E2E Document 12 (ai-roi)` ZERO times (grep count
0). A Worker-body title grep for doc-12 is unsatisfiable against the current canonical corpus for
the SAME structural reason it was unsatisfiable for docs 10/11. The title check that CAN hold —
and the one that pins the figures fixture's identity — is the origin HTML `<title>` == origin JSON
`title`, which the case now asserts explicitly (see case-1 output line 4). The Worker-side proof
is the strictly stronger origin-content comparison (35 fragments for doc-12 vs 1 title substring).

## Per-case results (harvest of record, commit 46557659, canonical corpus)
| case | exit | evidence highlights | verdict |
|------|------|---------------------|---------|
| CASE-1 minted-tokens | 0 | figures title check `"E2E Document 12 (ai-roi)"`; figures: 27 lines / 35 fragments (verbatim=17 rendered=18); plain: 1/1 verbatim; mcp-…0a: 1/1 verbatim | **PASS (the fix)** |
| CASE-2 never-minted | 1 | 404 correct branch; origin-article-requests: 1 | FAIL — supervisor-ruled structural (REGATE-002 judgment FAIL-2: incumbent reader consults origin for every grammar-valid token; zero-request clause void-by-internal-contradiction). UNCHANGED by this task — regression-neutral as contracted. |
| CASE-3 traversal | 0 | 404, no 500, zero origin requests | PASS |
| CASE-4 grammar-matrix | 0 | 4/4 accepted classes construct ≥1 origin request (incl. share-e2e-figures: 1); 4/4 lookalikes 404 with 0 requests; verbatim grammar in built bundle | PASS |

typecheck (`node --check` on the verifier): exit 0. Lint: biome does not cover this path
(config-ignored, exit 0 no-op — same posture as REGATE-002).

## Harness discovery that shaped the run protocol (route cache)
`/d/:token` asserts `Cache-Control: public, max-age=60` BY ROUTE CONTRACT
(next.config.ts headers(), 10-routing.md), and `wrangler dev --local` persists workerd's
CacheObject in `packages/web/.wrangler/state/v3/cache` across restarts. A worker shared across
sequential cases therefore serves cached renders — stale content bodies and zero origin requests
(observed: case-4 failed "share-e2e-figures … constructed no origin article request" and case-1
mismatched content, both with a worker that had answered the same URL seconds earlier). The
harvest manifest consequently runs each case via `run-one-case.sh`: fresh worker + purged cache
per case, pid-verified listeners, full teardown. Within one case no token repeats, so every
measurement is cold-cache. This is harness isolation of a committed caching contract — NOT a
change to the route's cache semantics.

## Residual
- never-minted remains structurally red per the supervisor ruling recorded in REGATE-002's
  judgment; fixing it requires a web-tree source change (out of this task's scope).
- The shared nonprod DB is mutated by peer agents mid-flight; one harvest attempt caught doc-11
  content replaced by a hostile-XSS probe (archived under incident-mutated-corpus-attempt/ —
  the verifier honestly died naming the fragment). The harvest of record ran in a
  stability-probed canonical window (see environment-incident.md).
