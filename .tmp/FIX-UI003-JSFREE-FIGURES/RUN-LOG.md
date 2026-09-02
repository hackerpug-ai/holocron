# Run ledger — FIX-UI003-JSFREE-FIGURES (all times 2026-09-02 local)

Environment for every run: real stack cold-booted by the e2e harness (`--hold` boot completed
11:05, gates 1–7 passed: seed 17/3 in 2.0s, vinext build gate, origin ready on private port 4112,
wrangler-local workerd ready on canonical 8788, late target identity gate passed). Canonical 4111
was peer-occupied by a standing process (pid 1451) — the private-port rule from the dispatch.

| run | spec variant | command surface | outcome |
|---|---|---|---|
| A (10:54) | zero-figure scratch (full harness) | `pnpm e2e:web -- --grep public-reader-server-only` | my AC-1 RED ×2 (figure_count 0); AC-4 pass ×2 is INVALID — cross-suite fixture contention (public-reader-page.spec re-applied a five-figure body mid-run). Kept as run-a-harness.log. |
| A2 (11:05) | zero-figure scratch (scoped) | held stack + `playwright test e2e/public-reader-server-only.spec.ts` | VALID negative control: AC-1 AND AC-4 RED ×2 (Expected 5, Received 0), exit 1 → ac-*-red-against-start.txt |
| B (11:05) | old origin-routed remotes (scoped) | same | RED ×2 but received 0 — see cache finding below |
| C (11:05) | first fixed fixture (scoped) | same | FAILED — received 0 — see cache finding below |
| green-run2 (11:2x) | fixed fixture (scoped) | same | AC-4 GREEN ×2; AC-1 RED at 2/5 — exposed the double-`assets` relative-link defect |
| green-run3 (11:29) | fixed fixture v2 (bare-id relative links) | same | **GREEN ×4, exit 0** — AC-1 5/5 loaded, 0 page errors, both projects; AC-4 5/5 both projects. Artifacts: run-c3-artifacts/ |
| guard (11:30) | — | `pnpm --filter @holocron/web verify:public-tree` | passed: allowed_client_files: 1 (error.tsx), loading_boundaries: 0 |

## Finding 1 — 60-second page-HTML cache window (documented SLA, not a defect)

The public page response carries `Cache-Control: public, max-age=60, s-mage=60`. Runs B and C ran
inside 60s of A2, whose zero-figure HTML was the cached representation — both received A2's cached
body (figure_count 0) regardless of the fixture body applied just before. This is why B/C show 0
rather than the reviewer's 3. Remediation for evidence: never change the fixture body and assert a
different body within one cache window; green-run3 ran after expiry with a stable body.

## Finding 2 — double-`assets` relative links (root cause of the residual 2/5)

The reader derives `assetBase = /d/<token>/assets` (page.tsx:119, write-prohibited) and
DocumentBody joins the markdown src to it (`resolveAssetSrc`). The fixture's legacy relative links
`assets/<id>` therefore rendered `/d/<token>/assets/assets/<id>` → no route → 404. Fix within
write scope: the fixture now authors document-local links as bare asset ids (`<id>`), which resolve
to `/d/<token>/assets/<id>` — the Worker asset route (WEB-006 semantics: server-side service-token
headers, no client JS, no origin credentials). All five figure srcs now hit that route; all five
return 200 image/png (verified by curl AND by AC-1's over-the-wire fates in the green artifact).

The same mismatch affects the platform seeder's canonical body (seed-e2e.ts:495 writes
`assets/<id>`) — production-side repair belongs to the platform/reader owners, not this task's
write scope (spec fixture + guard script + package.json only). Recorded for the orchestrator.

## Scope statement

Files changed: `packages/web/e2e/public-reader-server-only.spec.ts` ONLY (of the three
write-allowed files; the guard script and package.json needed no change). Evidence: this directory.
