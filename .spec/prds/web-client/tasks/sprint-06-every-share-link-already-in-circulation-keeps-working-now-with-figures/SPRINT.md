---
sequence: 6
timeline: Phase 2
status: planned
planned_from_roadmap_sha: 5bcf73de53ea85edc6813ed40436c184c6a34fa50c177a3110a038bf43caee3f
planned_from_source_sha: 7a2437d745c143f918a3af5b4b266abfe22fa130
planned_at: 2026-09-12T05:00:00Z
---

# Sprint 06: Every share link already in circulation keeps working, now with figures

**Status:** In Progress

**Proposed by:** `nextjs-planner` · `cloudflare-workers-planner` · `mcp-planner` · `mastra-planner` — promoted from provisional by `/kb-sprint-tasks-plan` (all four lenses DELIVERED across two fusion rounds; merged to 11 tasks / 49 pts), authored against the codebase as it is now.

## Overview

Promoted from provisional, authored against the codebase as it is today. The public hostname `docs.holocrnlib.com` is still served by the incumbent `holocron-docs-reader` Worker, whose markdown path has no image rule — so every figure is dropped at that hostname right now. This sprint moves the hostname onto the rewritten Next reader without changing a single URL, and proves that links already in other people's inboxes keep resolving to the same documents, now with their figures.

The roadmap sketched this as ~4 items and 8–13 points on the reasoning that "the code is already built, the risk is operational." **That is false for three of the four deliverables.** The twelve-token circulating fixture does not exist in any form — eight of nineteen seeded documents carry `e2e-share-token-<uuid>` values that BOTH readers refuse. Neither locked task-scope flow has a spec. And `journeys/j-cold-forward`, deferred by sprint 05 with `outstanding_ucs: ["UC-READ-06"]`, is a first-class deliverable this sprint owns and is the only sprint that can. The operational work — provisioning, preview verification and the cutover itself — is 16 of the 49 points.

## Human Testing Gate

**Gate:** A share token minted before the rewrite, fetched at `https://docs.holocrnlib.com/d/<token>`, returns that same document rendered by the new Next worker — with its figures loaded IF the source document carries any. **Amended 2026-09-12 (GATE06-AMEND, decision D2):** production carries 28 circulating tokens and 0 figure-bearing documents today (EDGE-006's independently verified baseline, `NO_FIGURE_BEARING_SHARED_DOCUMENT`), so "with its figures loaded" cannot be observed on any real pre-rewrite token right now. The figure-rendering PATH itself is proven on the seeded legacy fixture at step 3; production IDENTITY is proven at steps 17/22 by title plus a prose fingerprint plus the `x-holocron-cache` attribution header, with figure-count identity (0==0 today, becoming >=1 the moment any production document actually carries a figure) asserted honestly rather than faked.

**Entrypoint:** `https://docs.holocrnlib.com/d/<pre-rewrite-token>` opened in a browser with no login, on the real Cloudflare zone.

**Before (re-validated at promotion, observed 2026-09-12 by all four lenses and independently by the orchestrator):** The live hostname answers from the incumbent — `curl https://docs.holocrnlib.com/d/share-e2e-figures` returns HTTP 404 with a body byte-matching `packages/docs-reader/src/reader.ts`'s `noLongerSharedHtml()` and NO `x-holocron-cache` header. `holocron-web` **does not exist as a Worker at all** (`wrangler secret list --name holocron-web` → "Worker not found"), so there is nothing on the other side of the cutover; `packages/web/wrangler.jsonc` has no `routes`, no `vars` and no `workers_dev` key, and `packages/web/package.json` has no `deploy` script. `packages/platform/src/http/article.ts`'s `markdownToHtml` inline pass ends at line 551 with `escapeHtml` and carries NO `![...](...)` → `<img>` rule, so the incumbent renders every figure as escaped literal text. `E2E_RETOKENED_SHARE_TOKENS` (`seed-e2e.ts:156-162`) covers only documents 10, 11, 12, 18 and 19, so the twelve-token circulating set does not exist and `share-e2e-legacy` appears nowhere in the repo. `packages/web/lib/public-reader/unfurl.ts:46` still reads `process.env.PUBLIC_DOCS_ORIGIN` at MODULE SCOPE — the mechanism red-hat F-024 calls unproven under vinext on workerd — so `og:url`, `rel=canonical` and `og:image` still come from `page.tsx:138-143` `requestOrigin()`, which reflects `Host` verbatim. And `packages/web/e2e/j-cold-forward.spec.ts:488-522` is red for the WRONG reason: step 10 drives no revocation, it navigates to the still-live `share-e2e-long` and asserts 404. **Two corrections to the record, both verified:** the share-token grammars are byte-identical (`share-token.ts:24-26` ≡ `reader.ts:9-13`, same `i` flag), so AC-1 carries ZERO grammar risk and nothing here is funded to fix a divergence that does not exist; and red-hat F-006's "pathname-only key" is mis-stated — `proxy.ts:112` keys `\${url.origin}/__public-cache\${url.pathname}`, so a Host-spoofed request cannot poison the legitimate entry.

**Demonstrates:** UC-READ-06

## Task Detail Files

Each task carries its own AC/TC criteria and a machine-readable REQUIREMENT-CONTRACT v1 block.

- [PLAT-014](./PLAT-014-retoken-eight-seeded-documents-into-grammar-valid-circulatin.md)
- [MCP-004](./MCP-004-derive-the-share-document-promise-from-public-docs-origin-so.md)
- [EDGE-006](./EDGE-006-provision-holocron-web-s-secrets-and-vars-then-prove-a-first.md)
- [EDGE-005](./EDGE-005-bind-the-canonical-public-origin-through-the-proven-workerd.md)
- [MCP-005](./MCP-005-the-real-wire-mint-driver-the-t-read-024-no-drift-proof-a-th.md)
- [PLAT-015](./PLAT-015-pre-cutover-circulating-token-identity-recorder-and-immutabl.md)
- [READ06-001](./READ06-001-sprint-06-lane-part-1-the-twelve-circulating-links-resolve-u.md)
- [READ06-002](./READ06-002-sprint-06-lane-part-2-the-token-path-yields-exactly-two-outc.md)
- [READ06-003](./READ06-003-revive-journeys-j-cold-forward-make-step-10-really-unshare-t.md)
- [EDGE-007](./EDGE-007-the-real-hostname-cutover-gated-behind-the-reader-specs-bein.md)
- [EDGE-008](./EDGE-008-live-zone-token-matrix-contract-sweep-post-cutover-plus-the.md)
- [FIX-GATE06-3](./FIX-GATE06-3-bind-read-only-production-state-proofs-to-the-precutover-and-cutover-state-gate-steps.md) — gate repair, added 2026-09-12 by GATE06-AMEND
- [FIX-GATE06-4](./FIX-GATE06-4-live-zone-two-outcome-security-holdout-and-canonical-invariance-locked-flows.md) — gate repair, added 2026-09-12 by GATE06-AMEND

## Automated Functional Coverage

| Task | ACs | TCs | AC tiers | Test file(s) | Locked flow owned |
|------|-----|-----|----------|--------------|-------------------|
| PLAT-014 | 5 | 8 | 5×integration | `packages/platform/src/cli/__tests__/seed-e2e.test.ts` | — |
| MCP-004 | 4 | 4 | 4×unit | `tests/unit/public-share-mcp-tools.test.ts` | — |
| EDGE-006 | 5 | 6 | 5×integration | `packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs` | — |
| EDGE-005 | 4 | 9 | 4×e2e | `packages/web/e2e/sprint-04/opengraph-metadata.spec.ts`<br>`packages/web/e2e/sprint-06/canonical-origin.spec.ts` | — |
| MCP-005 | 7 | 9 | 1×e2e, 6×integration | `packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts`<br>`packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs` | — |
| PLAT-015 | 4 | 8 | 4×integration | `packages/platform/tests/integration/sprint06-circulating-tokens.test.ts` | — |
| READ06-001 | 2 | 10 | 2×e2e | `packages/web/e2e/sprint-06/circulating-links.spec.ts` | `UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite` |
| READ06-002 | 3 | 8 | 3×integration | `packages/web/e2e/sprint-06/token-path-outcomes.spec.ts` | `UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third` |
| READ06-003 | 3 | 8 | 2×e2e, 1×integration | `packages/web/e2e/j-cold-forward.spec.ts`<br>`packages/web/e2e/sprint-06/playwright-collection.test.mjs` | — |
| EDGE-007 | 4 | 4 | 1×e2e, 3×integration | `packages/web/e2e/sprint-06/edge-007-cutover.test.mjs` | — |
| EDGE-008 | 2 | 4 | 2×integration | `packages/web/e2e/sprint-06/token-matrix-live.spec.ts` | — |

**Flow closure (at task-expansion time):** `task_flows 2 / owned 2` · `journey_flows 1 / owned 1` · `blocked_flows 0`.
Verified by `flow_coverage_check.py --task-plan` (TRIPWIRE 4, `ok: true`, zero findings) and
`validate_scenario.py` over all 11 contracts (TRIPWIRE 2, zero violations).

**Flow closure (post-gate-run amendment, 2026-09-12 — GATE06-AMENDMENT.md):** the first full gate run
(GATE-RESULTS.md) found all 27 steps mapped only to LOCAL flows — steps 16-27 were never actually
proven against production. `human-flows.json` now carries `task_flows 14 / owned 14` ·
`journey_flows 1 / owned 1` · `blocked_flows 0` — 11 new locked flows (FIX-GATE06-3, FIX-GATE06-4)
bind gate steps 16-27 to real, read-only, replayable production checks (the one designed exception,
`MCP-005 AC-7` at step 25, mutates a purpose-made throwaway and revokes it on both exit paths).
Re-verified by `flow_coverage_check.py --task-plan` with a reconstructed task-plan artifact (the
original ephemeral one is never committed) — `owned_task_flows: 14/14`, `owned_journey_flows: 1/1`,
zero `FLOW_PROOF_UNOWNED`/`RED_PROOF_NOT_CAPTURE`/`SURFACE_POLICY_VACUOUS` findings. Two named,
accepted exceptions remain (see GATE06-AMENDMENT.md's checker-output section): `BROAD_PROOF_COMMAND`
on FIX-GATE06-3's 7 adopt-only ACs (verify commands correctly reuse EDGE-006/EDGE-007's own
already-shipped files, which the checker's `requirements[].verify` rule assumes every task writes
itself), and `--lane-root packages/web/e2e` must be passed explicitly (the checker's default,
`tests/`, does not match this project's `packages/web/e2e/sprint-NN/` convention for Playwright/bun
e2e specs — the same class of lane-root mismatch this file's own tooling-exception note above
already names for `packages/platform/tests/integration/`).

`journeys/j-cold-forward` is proven through the plan's `journey_proofs` record — post-integration,
e2e, `owner_task_id: READ06-003` — not through a task-local AC `flow_ref`.

> **Declared tooling exception (resolved upstream).** `packages/platform/tests/integration/`
> is a runner-owned lane: `vitest.workspace.ts` collects the `integration` project from there and
> from `tests/integration/` only, and per-sprint separation is a `sprintNN-` filename prefix across
> 136 of its 285 files. MCP-005's and PLAT-015's new tests live there, which the lane rule
> originally rejected, and no `--lane-root` value can admit both that root and
> `packages/web/e2e/sprint-06/` because `lane_dir` is derived as `{lane_root}/{sprint_id}/`.
> Two lenses reached this independently. The checker already carved out exactly this case for cargo
> integration tests; the carve-out has been generalised to any runner-declared integration root
> (`is_runner_owned_integration_test`, with tests), so TRIPWIRE 4 now passes on the merits rather
> than by waiver.

## Human Test Deliverable

**Test Steps:** *(27 — each runnable by a stranger verbatim)*

<!-- TESTING-GATE-START -->
- [ ] 1. **RUNNER PREP (GATE06-AMEND D3).** Export the nonprod database explicitly before anything else in this pane — a shell profile's ambient `DATABASE_URL` (pointed at mortal_context) is what made journeys/j-cold-forward's corpus restore fail-closed refuse during the 2026-09-12 run (GATE-RESULTS.md CORRECTION, cause B): `export DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod`. Then run `pnpm seed:e2e --reset --json`. This is a HARD PRECONDITION — the working database is stale at 18 documents and predates sprint-05's seed. Expect `"ok": true`, `"seed_version": 19`, `"documents": 19` (unchanged — this sprint retokens rows and adds none) and `"document_assets": 6`. Then `psql "$DATABASE_URL" -tAc "SELECT count(*) FROM documents WHERE share_token ~ '^(mcp-|share-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR share_token ~ '^share-[A-Za-z0-9]+-[A-Za-z0-9]+$'"` prints exactly `13`. Then `psql "$DATABASE_URL" -tAc "SELECT share_token FROM documents WHERE id = '00000000-0000-4000-8000-000000000001'"` prints the literal `e2e-share-token-00000000-0000-4000-8000-000000000001` — the frozen Sprint-29 comparator must NOT have been retokened.   `exercises: PLAT-014`
- [ ] 2. **RUNNER PREP (GATE06-AMEND D3), continued.** Start the origin with the SAME explicit nonprod database from step 1 (`DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod HOLO_ORIGIN_REQUEST_LOG=1 HOLO_KEY_MCP=$HOLO_KEY_MCP bun packages/platform/src/index.ts`, port 4111) and the built Worker pointed at that local origin explicitly (`ORIGIN_BASE_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web build:worker && ORIGIN_BASE_URL=http://127.0.0.1:4111 pnpm --filter @holocron/web dev:worker`, 127.0.0.1:8788). Run `jq -r '.tokens[]' packages/web/e2e/sprint-06/fixtures/circulating-tokens.json | while read t; do printf '%s %s\n' "$t" "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:8788/d/$t")"; done`. Expect exactly 12 lines, every one ending ` 200`, none ` 404` or ` 502`, with `share-e2e-legacy` among them.   `exercises: PLAT-014, READ06-001`
- [ ] 3. In a browser with no login, in a fresh private window, open `http://127.0.0.1:8788/d/share-e2e-legacy` — a token in the shape the previous standalone reader minted. Expect the document to render with its figures VISIBLE AS IMAGES, not as literal `![caption](...)` text. Then `curl -sS http://127.0.0.1:8788/d/share-e2e-legacy -o /tmp/legacy.html` and `grep -oE '<img [^>]*src="[^"]*"' /tmp/legacy.html` — expect exactly 3 lines, every `src` beginning `/d/share-e2e-legacy/assets/`. Then fetch the first of those asset URLs and expect `200 image/png`. This proves figures resolve through the Worker's OWN token-scoped asset route from RELATIVE references — something the live gate structurally cannot isolate, because production markdown may carry absolute URLs that `resolveAssetSrc:14` passes straight through.   `exercises: PLAT-014, READ06-001`
- [ ] 4. Run `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite"`. Expect `1 passed` and `.tmp/sprint-06-.../e2e-evidence/circulating-links.json` containing `"tokensChecked": 12`, twelve `200` statuses, `"pathShapeChangingRedirects": 0`, `"legacyDocumentIdStable": true`, and a `"mintedUrl"` beginning `https://docs.holocrnlib.com/d/`.   `exercises: READ06-001`
- [ ] 5. Run `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep "UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third"`. Expect `1 passed` and the matrix artifact containing six entries each `"contentType": "text/html"`, the valid-public entry at `"status": 200` with `"bodyCarriesTitle": true`, zero `"redirectedToSignIn": true`, zero JSON bodies, zero 500s.   `exercises: READ06-002`
- [ ] 6. With the Worker still on 127.0.0.1:8788, run `curl -sS http://127.0.0.1:8788/d/share-e2e-figures | grep -oE '<link[^>]*rel="canonical"[^>]*>'`. Expect exactly one line whose `href` is the absolute literal `https://docs.holocrnlib.com/d/share-e2e-figures` — NOT `http://127.0.0.1:8788/...`. Run it twice more with `-H 'Host: evil.example'` and `-H 'X-Forwarded-Proto: javascript'` and expect BYTE-IDENTICAL output. This proves the binding is really read inside a built Worker on real workerd — the thing red-hat F-024 said was unproven — before any production var depends on it.   `exercises: EDGE-005`
- [ ] 7. Confirm the deviations sprints 03, 04 and 05 deferred here are discharged rather than broken. Run the four sprint-04 head specs (`opengraph-metadata`, `unfurl-head`, `og-card-variants`, `opengraph-image-route`), each with its own flow-id `--grep`, expecting `1 passed` from each. Then `pnpm vitest run tests/unit/public-share-mcp-tools.test.ts tests/unit/public-share-mcp-tools-rn-parity.test.ts` expecting both to pass — `PUBLIC_DOCS_ORIGIN` is still the literal `https://docs.holocrnlib.com` and still in lockstep with the React Native twin.   `exercises: EDGE-005`
- [ ] 8. Run `export HOLO_KEY_MCP=e2e-revoke-mcp-key` then `node packages/web/scripts/mint-e2e-share-link.mjs`. Expect it to print `description origin == shareUrl origin -> https://docs.holocrnlib.com (no drift)`, `AC-2 shape ... -> MATCH`, `minted token accepted by packages/web/lib/share-token.ts -> yes`, `minted token accepted by packages/docs-reader/src/reader.ts -> yes`, and finally `mint-e2e-share-link: PASS`. If the description line and the shareUrl line disagree on origin it exits 1 with the T-READ-024 drift failure.   `exercises: MCP-004, MCP-005`
- [ ] 9. Run `pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts`. Expect the tail to read `Tests  4 passed (4)` — the three pre-existing origin assertions unchanged plus a fourth asserting the registry description and the stdio rehost description are byte-identical and both contain `PUBLIC_DOCS_ORIGIN`.   `exercises: MCP-004`
- [ ] 10. Run `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts`. Expect `Tests  3 passed (3)`. If the tail reads `3 skipped` the proof did not run — `PLATFORM_IT=1` was unset or Postgres unreachable — and the step FAILS.   `exercises: MCP-004, MCP-005`
- [ ] 11. Run `node packages/web/scripts/revoke-e2e-shared-document.mjs` with NO flags. Expect its tail four lines byte-for-byte as Sprint 05 shipped them, ending `revoke-e2e-shared-document: PASS`. This is the regression proof that lifting the JSON-RPC helper did not change the output contract `packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs` parses verbatim.   `exercises: MCP-005`
- [ ] 12. Run `node packages/web/scripts/revoke-e2e-shared-document.mjs --document-id 00000000-0000-4000-8000-b00000000012 --token share-e2e-long`. Expect `post-revocation GET /article/share-e2e-long -> 404` and `revoke-e2e-shared-document: PASS` — the targetable revocation the journey's step 10 has never been able to drive.   `exercises: MCP-005`
- [ ] 13. Run `pnpm --filter @holocron/web exec playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep "journeys/j-cold-forward"`. Expect `1 passed` with all ten journey steps reported, including one named for the real platform unshare API. Then run `pnpm seed:e2e --reset --json` expecting `"ok": true` — the journey really revokes `share-e2e-long`, so the corpus must be restored before anything else runs.   `exercises: READ06-003`
- [ ] 14. Run `grep -c -- '--grep-invert=journeys/' scripts/lib/e2e-web/harness.mjs` expecting `0`. Then run `pnpm e2e:web` from a cold start and expect the final summary to report `0 failed` with `journeys/j-cold-forward` among the passed titles — the journey now runs inside the managed harness rather than quarantined out of it.   `exercises: READ06-003`
- [ ] 15. Run `e2e_surface_check.py --governed` and `coldboot_check.py --governed` against each of `circulating-links.spec.ts`, `token-path-outcomes.spec.ts` and `j-cold-forward.spec.ts`. Expect all six invocations to print `PASS` and exit 0.   `exercises: READ06-001, READ06-002, READ06-003`
- [ ] 16. Bound to the locked flow `EDGE-006 AC-1` (GATE06-AMEND D1). PRE-FLIGHT 1 of 5 — the deploy principal. Run `npx wrangler whoami`. Expect account `d5110b1895ee190e145c0c8756f49879` (the id pinned in `packages/docs-reader/wrangler.jsonc`) and WRITE on `workers`, `workers_scripts`, `workers_routes`. Note `zone` is read-only and `ssl_certs` absent; that is EXPECTED to suffice because `docs.holocrnlib.com` already exists as a custom domain with a provisioned certificate and step 21 REASSIGNS rather than creates — but it is NOT verified. If step 21's attach is refused, HALT with `INSUFFICIENT_ZONE_SCOPE: reassigning the custom domain needs more than Zone:Read. Either move the domain by hand in the Cloudflare dashboard (recommended — one action, no new token) or provision Zone:Edit (DNS) and SSL and Certificates:Edit on the zone.`   `exercises: EDGE-006`
- [ ] 17. PRE-FLIGHT 2 of 5 — record the production corpus's true figure-bearing state; bound to the locked flow `EDGE-006 AC-2`. Run `bash packages/web/scripts/capture-circulating-baseline.sh`. Expect it to write `.tmp/sprint-06-.../zone-baseline.json` and print `baseline: N circulating tokens, M carry figures, gate token: <token>, expected figures: <count>`. **Amended 2026-09-12 (GATE06-AMEND D2):** as of this writing `M` is observed to be `0` (28 circulating tokens, 0 figure-bearing — `NO_FIGURE_BEARING_SHARED_DOCUMENT`, recorded as a corpus FACT, not a failure). This is EXPECTED and does not halt the gate: step 22's identity proof runs regardless, asserting figure-count IDENTITY with this step's own recorded count (0==0 today) rather than an unconditional `M >= 1`. Do NOT reword the gate and do NOT substitute a seeded fixture — the gate is about a link already in someone's inbox; the figure-rendering PATH is separately and unconditionally proven on the seeded legacy fixture at step 3.   `exercises: EDGE-006, PLAT-014, PLAT-015`
- [ ] 18. Bound to the locked flow `EDGE-006 AC-3` (GATE06-AMEND D1). PRE-FLIGHT 3 of 5 — the Access service token is accepted by the POLICY, not merely present in your shell. Run `set -a; source .env; set +a` then two curls against `https://origin-docs.holocrnlib.com/article/share-e2e-figures`: one WITH `CF-Access-Client-Id`/`CF-Access-Client-Secret` headers, one anonymous. Expect the credentialed request to return `404` and the anonymous control to return `403`. The 404-vs-403 split IS the pass signal: the credential passed Access and the origin then reported no such document (correct — that token exists only in the local seed). If the credentialed request also returns `403`, HALT: the service token is not accepted by the Access policy. Re-issue it and confirm it is added to the Access application for `origin-docs.holocrnlib.com`. Never echo a secret value.   `exercises: EDGE-006`
- [ ] 19. **Amended 2026-09-12 (GATE06-AMEND D1) — restated as a POST-CUTOVER STATE check; bound to the locked flow `EDGE-PROD/secrets-are-attached`.** Creating `holocron-web` and attaching its origin credentials was a ONE-TIME action (EDGE-006, already landed and live-verified) — a fresh gate run must never repeat a `wrangler secret put` or `wrangler deploy:preview`, only CONFIRM the credentials are still there. Run the read-only `npx wrangler secret list --name holocron-web` expecting BOTH `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET` listed. If either is missing, HALT with `MISSING_ORIGIN_ACCESS_SECRETS: getOriginAccessHeaders() returns null, origin.ts never constructs the hop, and every circulating link would answer 502.` (original text preserved below for provenance: creating the Worker and attaching secrets in the forced order — `deploy:preview` before `secret put`, before a final re-`deploy:preview` — remains EDGE-006's own one-time record, not something this step re-executes.)   `exercises: EDGE-006`
- [ ] 20. **Amended 2026-09-12 (GATE06-AMEND D1) — restated as a POST-CUTOVER STATE check.** The original preview pre-flight (fetch `https://holocron-web.<subdomain>.workers.dev/d/<gateToken>` BEFORE the route moved) was EDGE-006's own one-time proof, already done and live-verified — the preview address is now INTENTIONALLY dead (`workers_dev: false` landed with the cutover), so re-fetching it can no longer honestly reproduce that pre-flight. This step now confirms the permanent post-cutover fact instead; bound to the locked flow `EDGE-006 AC-5` (the preview chain's own recorded proof survives as evidence) AND `EDGE-007 AC-3` (the preview address stays dead). Run `curl -s -o /dev/null -w '%{http_code}\n' "https://holocron-web.<subdomain>.workers.dev/d/<gateToken>"` and expect a connection failure or `404` — NOT `200`. A `200` here means `workers_dev` reverted to `true` and two public addresses now serve the same document; HALT and treat that as a regression, not a pass.   `exercises: EDGE-006, EDGE-005, EDGE-007, READ06-001`
- [ ] 21. **Amended 2026-09-12 (GATE06-AMEND D1) — restated as a POST-CUTOVER STATE check; bound to the locked flow `EDGE-007 AC-4`.** The gap-free poll-and-deploy sequence below is EDGE-007's own ONE-TIME cutover action, already executed and live-verified (zero-gap, evidenced in EDGE-007's own review) — a fresh gate run must never repeat a production `wrangler deploy`, only CONFIRM the cutover's result is still true. Run the read-only `npx wrangler deployments list --name holocron-web` and expect the version id EDGE-007's own cutover printed to still be present, and `npx wrangler deployments list --name holocron-docs-reader` to still list at least one version predating this sprint (the rollback lever's other half — see step 27). (original one-time text preserved for provenance: start the gap-free poll — `bash packages/web/scripts/poll-circulating-token.sh "$(jq -r .gateToken .tmp/sprint-06-.../zone-baseline.json)" > .tmp/sprint-06-.../cutover-poll.log` — then in a second terminal `pnpm --filter @holocron/web run deploy`, confirming the domain-takeover prompt, then `grep -cv ' 200$' .tmp/sprint-06-.../cutover-poll.log` expecting `0`; this is the historical record of the cutover itself, not a step this gate re-executes.)   `exercises: EDGE-007`
- [ ] 22. **This is the sprint gate; bound to the locked flow `EDGE-007 AC-2`. Amended 2026-09-12 (GATE06-AMEND D2)** — figures are required only when step 17 recorded a figure-bearing gate token; today (M=0) the gate proves IDENTITY instead of figure count, becoming a figure-loaded proof automatically the moment step 17 ever records M>=1 for the chosen token, with no code change. In a browser with no login, in a fresh private window, open `https://docs.holocrnlib.com/d/<gateToken>` using the token from step 17 — a token already in circulation before the rewrite. Expect the page to render the same document title step 17 recorded; IF step 17 recorded expected figures >= 1, ALSO expect them VISIBLE AS IMAGES rather than literal `![caption](...)` text. Then `curl -sS -D - "https://docs.holocrnlib.com/d/<gateToken>" -o /tmp/gate.html` expecting `HTTP/2 200` and an `x-holocron-cache:` header line (the new Worker stamps it; the incumbent never did — this is what proves which Worker answered), and `grep -c '<img ' /tmp/gate.html` returning EXACTLY step 17's expected-figure count (today `0`, honestly — never asserted as `>= 1` while the corpus fact is `NO_FIGURE_BEARING_SHARED_DOCUMENT`).   `exercises: EDGE-007, EDGE-005, READ06-001, PLAT-015`
- [ ] 23. Bound to the locked flows `EDGE-007 AC-3` (one public hostname) and `READ06-CANON/canonical-string-is-stable-on-the-live-zone` (canonical invariance) (GATE06-AMEND D1). Run `curl -sS "https://docs.holocrnlib.com/d/<gateToken>" | grep -oE '<link[^>]*rel="canonical"[^>]*>'` expecting exactly one line whose `href` is `https://docs.holocrnlib.com/d/<gateToken>`. Then the same five more ways — trailing slash, `?utm_source=slack`, `#introduction`, the token upper-cased, and `-H 'Host: evil.example'` — expecting every response carrying a canonical element to state that SAME absolute string, never a request-reflected host. Then `curl -s -o /dev/null -w '%{http_code}\n' "https://holocron-web.<subdomain>.workers.dev/d/<gateToken>"` expecting a connection failure or `404`: `workers_dev: false` means the documents answer on exactly one public hostname.   `exercises: EDGE-005, READ06-002, EDGE-007`
- [ ] 24. Bound to the locked flows `EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception` and `EDGE-008/the-two-outcome-contract-holds-on-the-live-zone` (GATE06-AMEND D1). Run the four hostile paths plus a never-minted token against `https://docs.holocrnlib.com`: `/d/../api/documents`, `/d/<gateToken>/../../admin`, `/d/<gateToken>/assets/../../../etc/passwd`, `/d/<gateToken>%2f%2e%2e%2f`, `/d/share-e2e-neverminted`. Expect every line to report `200`, `404` or `308` with a content type beginning `text/html`; no `500`, no `302` to `/sign-in`, no `application/json`. DECLARED EXCEPTION: the doubly-encoded-slash shape is intercepted by Cloudflare's own zone edge with a 400 BEFORE any Worker runs — verified live, reproducible, independent of which Worker answers. It is recorded as a named exception, not silently passed; opening a WAF hole for a synthetic test literal is explicitly NOT recommended.   `exercises: READ06-002, EDGE-008`
- [ ] 25. Bound to the locked flow `MCP-005 AC-7` — the one step whose flow mutates production by design (a throwaway document, revoked on both exit paths; GATE06-AMEND D1/D5). Close the loop no other step can: prove a link that did not exist a second ago works. Run `export VERIFY_ORIGIN_URL=https://origin-docs.holocrnlib.com` and `node packages/web/scripts/mint-e2e-share-link.mjs --fetch-live` with the PRODUCTION scoped MCP key. It creates a PURPOSE-MADE THROWAWAY document (`sprint-06-cutover-verification-<uuid>`, filler body — never a document you wrote), shares THAT, fetches the returned URL on the real hostname expecting `200 text/html` with the throwaway's own title in the body and an `x-holocron-cache` header, then revokes it on both the success and failure paths. Expect the tail `mint-e2e-share-link --fetch-live: PASS`. Every other live step fetches a token that predates the cutover; only this one exercises the fresh-mint path. KNOWN RESIDUE: the platform has no delete verb for documents, so one unshared (private) throwaway remains per gate run — accepted deliberately rather than adding a destructive agent-callable tool.   `exercises: MCP-004, MCP-005`
- [ ] 26. Bound to the locked flow `EDGE-008/the-two-outcome-contract-holds-on-the-live-zone` (GATE06-AMEND D1; FIX-GATE06-4 renames this test from its prior id, which collided with the local flow at steps 1/5/11 — same file, same assertions). Run `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone"` against the live zone. Expect `1 passed` with the per-case status/content-type capture landing under `.tmp/EDGE-008/live-matrix.json`.   `exercises: EDGE-008`
- [ ] 27. Bound to the locked flow `EDGE-007 AC-4` (same flow as step 21; GATE06-AMEND D1). Confirm the rollback is armed, without touching any network. Run `grep -c 'docs.holocrnlib.com' packages/docs-reader/wrangler.jsonc` expecting `1` — the incumbent's config STILL claims the custom domain, and that surviving claim IS the rollback lever: `pnpm --filter @holocron/docs-reader deploy` takes the hostname straight back in one command. Then `npx wrangler deployments list --name holocron-docs-reader` expecting the incumbent still deployed with its versions intact, and `npx wrangler deployments list --name holocron-web` expecting the version id step 21 printed. Retiring the incumbent is UC-READ-06 AC-4, a RELEASE gate, and is deliberately NOT performed in this sprint.   `exercises: EDGE-007`
<!-- TESTING-GATE-END -->

## Tasks

| ID | Title | Agent | Type | Points | Wave | Status |
|----|-------|-------|------|--------|------|--------|
| PLAT-014 | Retoken eight seeded documents into grammar-valid circulating fixtures, and give share-e2e-legacy a figure-bearing body | mastra-implementer | MIGRATION | 5 | A | ⬜ Pending |
| EDGE-005 | Bind the canonical public origin through the proven workerd accessor and delete the unproven module-scope process.env read | nextjs-implementer | CONFIG | 5 | B | ⬜ Pending |
| MCP-004 | Derive the share_document promise from PUBLIC_DOCS_ORIGIN so the description cannot drift from the returned shareUrl | mcp-implementer | FEATURE | 3 | A | ⬜ Pending |
| EDGE-006 | Provision holocron-web's secrets and vars, then prove a first UNROUTED deploy end-to-end on real Cloudflare edge | cloudflare-workers-implementer | CONFIG | 5 | A | ⬜ Pending |
| MCP-005 | The real-wire mint driver, the T-READ-024 no-drift proof, a throwaway-document live cutover check, and a targetable revoke driver | mcp-implementer | INFRA | 8 | B | ⬜ Pending |
| PLAT-015 | Pre-cutover circulating-token identity recorder and immutable-baseline comparator | mastra-implementer | INFRA | 3 | B | ⬜ Pending |
| READ06-001 | Sprint-06 lane part 1 — the twelve circulating links resolve unchanged, and a freshly minted URL matches the documented shape | nextjs-implementer | FEATURE | 5 | C | ⬜ Pending |
| READ06-002 | Sprint-06 lane part 2 — the token path yields exactly two outcomes across the matrix, the hostile paths, and the punctuation variants | nextjs-implementer | FEATURE | 3 | C | ⬜ Pending |
| READ06-003 | Revive journeys/j-cold-forward — make step 10 really unshare, then un-quarantine the journey from the managed harness | nextjs-implementer | INFRA | 5 | D | ⬜ Pending |
| EDGE-007 | The real hostname cutover — gated behind the reader specs being green, with a proven no-gap deploy and a rollback preserved on purpose | cloudflare-workers-implementer | CONFIG | 8 | E | ⬜ Pending |
| EDGE-008 | Live-zone token-matrix contract sweep post-cutover, plus the reachable-surface security holdout | cloudflare-workers-implementer | INFRA | 3 | F | ⬜ Pending |
| FIX-GATE06-3 | Bind read-only production-state proofs to the pre-cutover and cutover-state gate steps | cloudflare-workers-implementer | FEATURE | 3 | G | ⬜ Pending |
| FIX-GATE06-4 | Live-zone two-outcome, security-holdout, and canonical-invariance locked flows | cloudflare-workers-implementer | FEATURE | 3 | G | ⬜ Pending |

**Waves:** A(3: PLAT-014 ∥ MCP-004 ∥ EDGE-006) → B(3: EDGE-005 ∥ MCP-005 ∥ PLAT-015) → C(2: READ06-001 ∥ READ06-002) → D(1: READ06-003) → E(1: EDGE-007) → F(1: EDGE-008) → G(2: FIX-GATE06-3 ∥ FIX-GATE06-4, GATE06-AMEND 2026-09-12) — 13 tasks · 55 points · 0 dark

> **EDGE-005 moved A → B at expansion.** `nextjs-planner` found that `scripts/lib/e2e-web/harness.mjs` sits in BOTH PLAT-014's write set (the `EXPECTED_SEED.document_assets` 3 → 6 literal at line 162) and EDGE-005's (the run-scoped `.dev.vars` writer near line 345), which contradicted wave A's disjoint-write-set claim. The edits are in different regions, so the fix is sequencing, not dropping either: EDGE-005 now depends on PLAT-014 and runs in wave B. Removing the `.dev.vars` line to force disjointness would leave the managed harness unbound and send the re-pointed sprint-04 head specs red.

**Dark tasks:** none

> **Task types corrected at TRIPWIRE 4.** Five tasks were typed `FEATURE` against only two locked
> task flows. In this repo's convention — verified against shipped sprint 05, which passes the same
> checker cleanly — `FEATURE` means "this task OWNS a locked task-scope flow", and every one of its
> non-unit ACs must carry that flow's `flow_ref`, `test`, and `run_cmd`. Everything else that does
> real work is `INFRA` / `CONFIG` / `MIGRATION`. Sprint 06's two task flows are owned by READ06-001
> and READ06-002; the retypes are EDGE-005 → CONFIG, MCP-005 → INFRA, PLAT-015 → INFRA,
> READ06-003 → INFRA, EDGE-008 → INFRA. The sharpest case: PLAT-015 AC-1 and READ06-001 AC-1 were
> BOTH claiming primary ownership of the links flow. Each retype was authored by the proposing
> lens, not by the orchestrator. Points, waves and dependencies are unchanged.

> **Corrections applied at expansion, all three found by the lenses reviewing the orchestrator's own SPRINT.md:**
> 1. **PLAT-015 was DARK.** It appeared in zero `exercises:` annotations across all 27 steps while this file claimed `0 dark`. The orchestrator asserted that figure without running the silent-dark check. Steps 17 and 22 perform work PLAT-015 owns — the pre-cutover baseline capture, and the post-cutover proof that a pre-rewrite token resolves to the RECORDED document — and now name it.
> 2. **Wave-A write collision** on `scripts/lib/e2e-web/harness.mjs` (see the note above the task table).
> 3. **`packages/web/e2e/sprint-06/fixtures/circulating-tokens.json` had no owner.** Gate step 2 reads it and it was in no task's write set. READ06-001 owns it (its lane, wave C, no wave-A conflict) and MUST GENERATE it from PLAT-014's exported `E2E_CIRCULATING_SHARE_TOKENS` rather than hand-write it — a second hand-maintained list is how the fixture and the database drift the first time the retoken map changes.

## Source Coverage

`06-uc-read` (UC-READ-06) · `10-technical-requirements/04-api-design` · `11-e2e-testing-criteria` (T-READ-023, T-READ-024, T-READ-025)

## Capability Coverage

- **CAP-EDGE-01**: URL shape preserved exactly across the cutover — every circulating token resolves at the same `/d/<token>` address, with a pre-cutover identity baseline compared after.
- **CAP-BFF-04**: `shareUrl` passed through verbatim, never constructed — the share tool's promised URL and its returned value derive from ONE constant, and the typed client's `shareUrl` is tightened to required so no BFF author can add a fallback. *Honestly bounded: there is no tRPC BFF until Sprint 07, so the pass-through itself defers; what this sprint proves is the precondition.*

## Blocks

- Blocks: — · Dependent on: Sprints 01, 05

## Promotion Notes (carried from the four-lens merge)

**The sketch was wrong about which half is hard.** "The code is already built, the risk is operational" is false for three of four deliverables. The fixture is not built, neither locked flow has a spec, and the journey is a first-class deliverable. Only EDGE-006/007/008 (16 pts) is the operational work described.

**Eight retoken entries, not seven — a run-order defect caught by one lens reviewing another.** `E2E_RETOKENED_SHARE_TOKENS` maps document 19 → `share-e2e-revoked`, the deliberately revocable fixture. A seven-entry version puts it inside the circulating twelve, where READ06-002 must revoke it while READ06-001 asserts 200 on all twelve — same wave, run-order-dependent, a lane that cannot pass twice. Four circulating-eligible exist (10, 11, 12, 18), eight are added (2-9), thirteen grammar-valid total.

**The rollback conflict, resolved by concession.** `nextjs-planner` proposed stripping the custom-domain entry from `packages/docs-reader/wrangler.jsonc`; `cloudflare-workers-planner` rejected it and `nextjs-planner` then conceded its instruction "would have silently disarmed it." Cloudflare's control plane, not the config file, tracks domain ownership, so the surviving declaration is exactly what makes the one-command rollback reclaim it. The entry STAYS; stripping it belongs to AC-4's decommission sprint.

**The preview split is mandatory, not prudent.** Secrets cannot be set on a Worker that does not exist, so `holocron-web`'s first-ever deploy cannot carry the CF Access credentials — and a Worker without them 502s every request. Therefore the first deploy MUST NOT carry the hostname. Steps 19-21 encode the forced order. If an implementer collapses the two deploy targets into one, pre-flight step 20 loses its address and the cutover reverts to deploy-and-hope.

**Two corrections to the inherited record.** The token grammars do NOT diverge (byte-identical, same `i` flag) — AC-1 carries zero grammar risk. And red-hat F-006's "pathname-only cache key" is mis-stated: the key includes the origin, so the Host-spoof poisoning window it describes does not exist as written; the genuine exposure is head reflection, which EDGE-005 closes.

**Unresolved and deliberately fail-closed:** the two edge lenses disagree on whether `zone: read` suffices to reassign an existing custom domain. Neither can settle it without attempting the attach, which IS the production change. Step 16 records the expectation and step 21 halts with `INSUFFICIENT_ZONE_SCOPE` naming both remedies; moving the domain by hand in the dashboard is the recommended path over minting a zone-edit token for a once-ever action.

**Scenario clauses that are not implementable as written**, all recorded as declared deviations rather than quietly satisfied: `doc-0417` is not a storable value and no response exposes a document id; `migration_fixture` names a seeder that does not exist; "tokens minted by the previous standalone reader" is a category error (that reader never minted tokens); the matrix `start_state`'s "1 public and 1 revoked document" is false in both directions.

**Known residue, accepted:** the platform has no delete verb for documents, so step 25 leaves one unshared (private) throwaway per gate run. Adding a destructive agent-callable `delete_document` to tidy a test fixture was judged a poor trade.
