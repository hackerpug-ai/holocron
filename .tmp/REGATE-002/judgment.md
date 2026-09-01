# REGATE-002 — honest judgment on the four verifier cases (real workerd :24617 + real origin :24619 + real holocron_nonprod + request-log channel)

## Case results (against the settled fixture)
| case | exit | status | origin-article-requests | verdict |
|------|------|--------|--------------------------|---------|
| minted-tokens    | 1 | 200 (figures) then FAIL on 2nd token | n/a (marker check) | FAIL — marker/fixture mismatch |
| never-minted     | 1 | 404 (correct branch) | 1 | FAIL — grammar-valid token consults origin |
| traversal        | 0 | 404 | 0 | PASS |
| grammar-matrix   | 0 | 4 accepted / 4 rejected | rejected: 0 | PASS |

## FIX-ASSET-REQLOG accounting judgment (the "judge honestly" clause)
The request-log channel now records kind:"article" AND kind:"asset" lines; both contain
"/article/" in path, so the verifier's countArticleLines() counts both. Verified against
.tmp/REGATE-002/origin-request-log.jsonl: every line in every measured window was a REAL
request the origin received; NO asset-request lines appeared in any case window, so the new
accounting did NOT inflate or distort any case result. The never-minted "1" is one real
/article/share-e2e-neverminted article request (ts 10:32:10.858Z, outcome 404) — not an
accounting artifact.

## FAIL 1 — minted-tokens: marker/fixture mismatch, NOT a boundary failure
The case requires, per minted token: worker body must contain the origin HTML <title>.
- share-e2e-figures: PASS — doc 12's content embeds the title as its first markdown h1, so
  the rendered page carries "E2E Document 12 (ai-roi)".
- share-e2e-plain / mcp-...0a: FAIL — canonical seed content (seed-e2e.ts, n!==12 branch,
  unchanged since before PLAT-001's retoken-only ea8c0ba6) is a one-liner that does NOT embed
  the title; the reader maps no title prop (page.tsx publicReaderProps: markdown, assetBase,
  publisher, publishedAt, category, readingTime, wordCount — no title), so the string
  "E2E Document 11 (competitive-analysis)" / "E2E Document 10 (libraries)" appears nowhere in
  the response. The pages DO carry real origin-derived content (one-liner rendered + RSC
  payload) through real workerd with HTTP 200 — the boundary, wiring, and origin hop are
  working; only the verifier's title-presence heuristic is unsatisfiable for these two tokens
  against the canonical corpus. WEB-002's original evidence never executed this case GREEN
  (worker stack absent on its base — ac-1-seeded-artifact.txt: "Worker-side GREEN ... is NOT
  yet observable in this worktree"), so this is the first-ever execution of the check.

## FAIL 2 — never-minted: AC-2's zero-origin-request property contradicts incumbent fidelity
share-e2e-neverminted is grammar-VALID (^share-[A-Za-z0-9]+-[A-Za-z0-9]+$). The incumbent
reader (packages/docs-reader/src/reader.ts handlePublicReaderRequest) — the fidelity reference
WEB-002 lifts — fetches the origin for EVERY grammar-valid token and mirrors the origin 404 as
its "No longer shared" page. The landed web tree (lib/public-reader/origin.ts +
app/(public)/d/[token]/page.tsx) is faithful: origin was asked (log line, outcome 404), the
public route returned a real 404. Mintedness of a valid-grammar token is not locally knowable,
so "404 AND zero origin requests" is structurally unsatisfiable without abandoning incumbent
fidelity (a local mint registry / different invalid-token semantics = a SOURCE change, out of
REGATE-002 scope). WEB-002's own AC-2 evidence was honest RED only (no worker existed); this
property was never observed GREEN before this re-gate.

## PASS 1 — traversal
..%2F..%2Fapi%2Fdocuments -> real 404 (no 500), real HTML, zero origin requests. PASS.

## PASS 2 — grammar-matrix
Built Worker bundle inspected (1568 files); verbatim incumbent grammar found in
packages/web/dist/server/_next/static/share-token-1XzTKt29.js.
accepted (each constructs >=1 origin request): mcp-<uuid> 200; share-<uuid> 404-origin-404;
bare UUID 404-origin-404; share-e2e-figures 200.
rejected (each 404, 0 origin requests): tok-abc; e2e-share-token-...000001 (stale legacy
fixture NOT rescued); share-e2e-figures-extra; mcp-not-a-uuid.
origin-article-requests-for-rejected: 0. PASS.

## Environmental notes
- Peer seed churn (see fixture-check.txt): transient token flip during verifier run #1;
  assets 3 -> 6; docs 13-17 appeared. All cases above were captured against the settled,
  stability-probed state.
- Stack: worker = project-local wrangler 4.127.1 `wrangler dev --local --port 24617` on the
  vinext build; origin = `bun packages/platform/src/index.ts` on 127.0.0.1:24619 with
  DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod, HOLO_BIND_HOST=127.0.0.1,
  HOLO_ORIGIN_REQUEST_LOG=1, VERIFY_ORIGIN_REQUEST_LOG=<worktree>/.tmp/REGATE-002/origin-request-log.jsonl.
  Worker bindings via packages/web/.dev.vars (ORIGIN_BASE_URL + non-empty dummy CF Access
  tuple — the local origin performs no Access validation; file deleted after capture).
