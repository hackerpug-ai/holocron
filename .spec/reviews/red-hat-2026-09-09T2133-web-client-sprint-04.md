# Red-Hat Review Report

**Report Date**: 2026-09-09T21:33:48Z
**Target**: Sprint 04: A share link previews as a research write-up before it is opened (.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened)
**Reviewed By**: nextjs-reviewer, cloudflare-workers-reviewer, mastra-reviewer, security-reviewer, test-quality-reviewer
**Test-reality lens**: ran (implemented mode)

## Executive Summary

The implementation is real. All five seats ran anti-stub recipes and found zero product stubs: the unfurl head is a genuine pure derivation, the OG route's compiled chunk carries the full Satori/OGCard/ImageResponse render, the GREATEST projection is real SQL, and the gate's raw step logs are honest runs — no fabrication anywhere. The sprint does not hold, though, on three fronts. First (4 seats agree), the immutable card URL is keyed on an `updatedAt` that never moves when a document is edited, so the sprint's own "an edit mints a new URL within one 60s TTL" safety property is false — a stale card can serve for up to a year. Second (3 seats agree), the 18-step gate's recorded evidence is a projection of two locked-flow replays; several steps (12's purge/MISS→HIT, 13/16's visual claims, 3/11/12's specific claims) passed without their documented observable ever being observed. Third, the sprint's namesake visual — the hero being the document's FIRST figure — has no automated oracle at all. Verdict: needs-revision.

Every finding carries an `F-NNN` id and an arrow to the change that closes it. A CRITICAL or
HIGH finding with neither `→ CHG-NNN` nor `→ NO-CHANGE:` blocks the report (`check-report.sh` G1).

## HIGH Confidence Findings (3+ Agents Agree)

- [ ] F-001: The immutable `?v=` version key is inert — `article.ts:40` projects `GREATEST(created_at, COALESCE(published_at, created_at))`, but every content-edit path (`mcp/executor.ts:1699-1702` update_document, `hono-app.ts:1044-1052` import append) touches neither column, and re-publish COALESCEs (`publish-report.ts:103`). An edit changes the card's pixels, never its URL: stale title/hero serves from worker cache + CDN + crawler caches for up to a year. Contradicts READ03-004:88 and SPRINT.md:75 and gate step 11's stated rationale. Security seat classifies it as a semantic stub (the "version key" is a stub of a content version); security vector 5 verdict FAIL. | Severity: HIGH → CHG-001
      Agents: mastra-reviewer, cloudflare-workers-reviewer, security-reviewer, test-quality-reviewer
- [ ] F-002: Gate-evidence projection loss — all 18 steps' recorded evidence is the same two locked-flow playwright replays, so steps whose documented observable is NOT in those flows were recorded pass without observation: step 12's stop-purge-restart MISS→HIT procedure, steps 13/16's human-visual claims, steps 3/11/12's specific claims (`?v=` equality, exact immutable headers, cold MISS — the strong oracles live in `opengraph-image-route.spec.ts`/`unfurl-head.spec.ts`, which the gate never runs), and the TC-9/TC-12 origin-outage branch has no executed run anywhere. Evidence is real and unforged; it substitutes, it does not observe. | Severity: HIGH → CHG-003
      Agents: test-quality-reviewer, cloudflare-workers-reviewer, mastra-reviewer

## MEDIUM Confidence Findings (2 Agents Agree)

- [ ] F-003: A versioned card cached while a document was live keeps HITting with the title card after the document is revoked/withdrawn (`route.ts:159-196` — cache match precedes any liveness check), for up to 1 year, on an identity-free URL, for anyone holding the versioned URL. Fresh requests are clean; only the cached entry leaks. | Severity: MEDIUM → CHG-002
      Agents: security-reviewer, cloudflare-workers-reviewer
- [ ] F-004: The sprint's verify claims do not reproduce at the sprint-complete tree: `pnpm lint` fails with 6 biome errors in `packages/web/scripts/verify-*.mjs` (pre-date sprint-04), and `typecheck` exits 2 on stale mixed-generator `.next/types` artifacts (zero source errors; PLAT-010 also disclosed LEFTHOOK=0 with pre-existing TS2322s, trunk state unresolved). | Severity: MEDIUM → CHG-007
      Agents: nextjs-reviewer, cloudflare-workers-reviewer
- [ ] F-005: Unbounded hero buffering — `route.ts:97-101,273-279` buffers the whole origin asset with no size/mime cap before satori, against workerd's 128MB isolate ceiling; an oversized or non-image hero makes every uncached render pay (Error 1102) or 502-per-request (SVG throws). | Severity: MEDIUM → CHG-012
      Agents: cloudflare-workers-reviewer, security-reviewer
- [ ] F-006: `requestOrigin()` (`page.tsx:133-138`) reflects Host + x-forwarded-proto verbatim into og:url/canonical/og:image, and `proxy.ts:198-218` caches the head publicly 60s under a pathname-only key — a spoofable-Host poisoning window. Harness-only exposure today; both seats defer to Sprint 06's PUBLIC_DOCS_ORIGIN cutover. | Severity: LOW → NO-CHANGE (upstream, below)
      Agents: nextjs-reviewer, security-reviewer
- [ ] F-007: `?v=${updatedAt}` interpolated un-encoded (`unfurl.ts:184`) — an ISO `+00:00` offset decodes as a space and corrupts the version-equality key. Inert today, silent breakage if the value shape changes. | Severity: LOW → CHG-005
      Agents: nextjs-reviewer, security-reviewer

## LOW Confidence Findings (Single Agent)

- [ ] F-008: NO_ORACLE on hero identity — `nominateHeroAsset` (`unfurl.ts:135`) has zero test references; `resolveHero` (`route.ts:260-280`) silently degrades to the no-hero variant on any failure. Deleting the hero entirely keeps every automated assertion green (CARDS-DIFFER still passes on title bytes). The sprint's namesake visual is unverifiable by machine. | Severity: HIGH → CHG-004
      Agent: test-quality-reviewer
- [ ] F-009: NO_ORACLE on visual composition (gate steps 13/16) — dark-never-white field, accent bar, 58/42 split, contain-not-crop, 8% glyph are human-Preview claims recorded pass via a flow that asserts none of them; a white-field or centre-cropped card ships green. | Severity: MEDIUM → CHG-004
      Agent: test-quality-reviewer
- [ ] F-010: Render-phase failures are answered as a broken 200 — @vercel/og renders inside the body stream's async start, so `route.ts:343-349`'s catch cannot see satori/resvg failures; a break emits a broken 200 already carrying immutable headers + a cache stamp, not the comment's "502 no-store". | Severity: MEDIUM → CHG-009
      Agent: cloudflare-workers-reviewer
- [ ] F-011: The cache key trusts the client's `?v` (`route.ts:159-164` embeds `url.search` verbatim) — any `?v` forces a full render + cache entry under an attacker-chosen key on an ungated route (cache-cardinality/render amplification), and becomes a poisoning vector once the key actually rotates. | Severity: MEDIUM → CHG-010
      Agent: cloudflare-workers-reviewer
- [ ] F-012: READ03-004's MUST clause "run `npx vinext check` first" has no recorded verdict anywhere except an inline comment; no evidence next/og was tried before the pre-authorized @vercel/og fallback. | Severity: MEDIUM → CHG-008
      Agent: cloudflare-workers-reviewer
- [ ] F-013: No durable test pins `updatedAt` in the served origin JSON — the committed AC-1 test is pure literal-row, and the web `?v=` assertion survives removal of the SELECT column because `unfurl.ts:69-73` falls back to publishedInstant. Dropping the projection passes every automated test; only the manual gate catches it. | Severity: MEDIUM → CHG-006
      Agent: mastra-reviewer
- [ ] F-014: PLAT-011's title test derives expected titles from `e2eDerivedTitle` — the same seam the seed consults; a typo'd literal in `E2E_RETITLED_DOCUMENTS` passes the test, and only human gate step 2 pins the locked literals. | Severity: MEDIUM → CHG-006
      Agent: mastra-reviewer
- [ ] F-015: PLAT-011 task-file drift — the AC-2 scenario claims doc-12 content begins "Seeded e2e document #12…", never true (doc 12 has carried the markdown-reading fixture since PLAT-002); the test asserts the real opener but the deviation is unrecorded. | Severity: LOW → CHG-008
      Agent: mastra-reviewer
- [ ] F-016: Gate-step mapping labels misstate coverage — `opengraph-metadata.spec.ts:159` labels the PNG-decode test "gate step 13" (that is step 7's contract) and `no-figure-unfurl.spec.ts:127` labels CARDS-DIFFER "gate step 16" (it is 15). | Severity: LOW → CHG-015
      Agent: test-quality-reviewer
- [ ] F-017: Content-type oracle looseness in the two gate-flow specs — `opengraph-metadata.spec.ts:162` and `no-figure-unfurl.spec.ts:110` assert `/^image\//` while the gate text says `image/png`; an image/jpeg regression passes the gate flows (the exact literal lives only outside the gate set). | Severity: LOW → CHG-015
      Agent: test-quality-reviewer
- [ ] F-018: Sentence-boundary precision — the 60-char description cut accepts a decimal `.` as a terminator and a mid-word 200-char cut passes every current oracle; the "never mid-word" property is unobserved. | Severity: LOW → CHG-013
      Agents: nextjs-reviewer (terminator fix), test-quality-reviewer (missing oracle)
- [ ] F-019: shrink — `unfurl-head.spec.ts:26-66` duplicates ~45 lines of helpers already exported by `e2e/fixtures/unfurl-head.ts`. | Severity: LOW → CHG-014
      Agent: nextjs-reviewer
- [ ] F-020: Absolute-URL body images pass through verbatim (`resolve-asset-src.ts:14`) — every forwarded reader's IP/service is disclosed to arbitrary third-party hosts inside a page branded "Shared from Holocron". Inherited behavior, but the sprint owns the extracted module and the card side already models the correct degrade rule. | Severity: LOW → CHG-011
      Agent: security-reviewer
- [ ] F-021: Non-ASCII title glyphs unpinned — the card embeds a 14.3K latin-subset ttf; tofu or a runtime `loadDynamicAsset` fetch for non-ASCII titles is unobserved. | Severity: LOW → CHG-004
      Agent: cloudflare-workers-reviewer
- [ ] F-022: READ03-001's own `unfurl-head.spec` has no captured run anywhere in the evidence tree (ACs are flow-bound, so oracle coverage is intact, but the lane itself was never recorded). | Severity: LOW → CHG-003
      Agent: nextjs-reviewer
- [ ] F-025: Gate step 11 reuses `$OG` from step 7 — a stranger in a fresh shell gets an empty variable (step 12 re-derives it; 11 should too). | Severity: LOW → CHG-003
      Agent: security-reviewer
- [ ] F-026: Titleless documents emit no og:title at all (vinext skips falsy content) — a quiet degradation worth knowing, not an injection. | Severity: LOW → NO-CHANGE (informational)
      Agent: security-reviewer

## OVER-ENGINEERING (scoped to the artifact)

Lean already (in artifact scope). All five seats: the route-owned cache/stamp layer, the Vary-suppression header, the token-grammar gate, and the empty PUBLIC_DOCS_ORIGIN seam are load-bearing for pinned ACs, not theater. cf's micro-notes (6-line SatoriWeight union cast `route.ts:77-81`; WorkersCache re-declared `route.ts:104-107` vs proxy.ts:45-48) carry no FIX demand and stay notes. The one scoped shrink finding is F-019 above (→ CHG-014, advisory).

dropped_out_of_scope: 0

## Agent Contradictions & Debates

| Topic | Agent A | Agent B | Assessment |
|-------|---------|---------|------------|
| Stale-card severity | mastra/cf: HIGH (correctness + contract violation) | security: MEDIUM overall (vector 5 FAIL but status NEEDS_FIXES not blocker) | HIGH stands — 4 agents on the root cause, severity = max of findings; the task text's own safety property is undelivered. |
| Step 11 cache-header evidence | testq: gate flows contain ZERO cache-header assertions, step 11 unobserved | cf: step 11 honest — exact literals asserted at `opengraph-image-route.spec.ts:187-230` | Both right: the oracle exists in the lane spec; the dispute is whether the gate's recorded evidence observes it. It does not → CHG-003. |
| Lint failure ownership | nextjs: inherited debt, files pre-date sprint, "not a sprint-04 stub" | task record: READ03-001 claims "lint exit 0" | Claim does not reproduce at the sprint tree; per repo boy-scout rule the fix lands regardless of blame → CHG-007. |
| TC-7 withdrawn-card fakeability | cf: route-lane assertion alone would pass an empty 200 (fakeable) | testq: route lane STRONG | Resolved by cross-lane closure: `og-card-variants.spec.ts:213-270` PNG contract + 3-way byte-distinct closes it. No change. |
| Gate step 3/4 evidence quality | mastra: flow playback, not the literal curl/jq probes; step 4 durably covered by FIX-PLAT-009-1 | testq: step 3's `?v=` presence-only oracle misses the publishedAt fallback | Same projection root as F-002; CHG-003's third flow maps the lane specs onto steps 3/11/12. |

## RECOMMENDED CHANGES (the change set)

The deliverable. One entry per ROOT CAUSE — not one per finding — ordered by severity. This is
what a fixer executes and what `kb-orchestrate` transcribes into a `REDHAT-FIX-*` task row.

### CHG-001 — Make the immutable card key track edits (real `updated_at`) · HIGH · effort M
- **Closes**: F-001 (gate step 11's rationale becomes true as a side effect)
- **Target**: `NEW: packages/platform/src/db/migrations/00XX_documents_updated_at.sql` (0047 is taken at HEAD; number assigned at landing)
- **Now**: `article.ts` derives `updatedAt` as `GREATEST(created_at, COALESCE(published_at, created_at))`; no edit path touches either column, so `?v=` never changes on edit and the 1-year immutable card URL serves stale pixels.
- **Change to**: add `documents.updated_at timestamptz NOT NULL DEFAULT now()` (migration + schema); set `updated_at = now()` in `update_document` (`executor.ts:1699-1702`) and the import-append path (`hono-app.ts:1045`); change `article.ts:40` to select the real column (the swap the article.ts:36-39 comment already anticipates). Zero consumer change — `unfurl.ts:184` and the route keep working as-is. NOTE: the migration + two write paths sit outside sprint-04's original file set — land this as a platform follow-up task owned with PLAT-010; the `article.ts:40` edit is in-set.
- **Verify**: via the running origin, update a seeded doc's content, wait ≤60s, re-fetch the head and diff `og:image`'s `?v=` — it MUST differ (fails today); re-run `pnpm seed:e2e --json` and gate step 4 (byte-freeze sha `8774761a…`) stays green.

### CHG-003 — Gate-evidence honesty: observe the steps the flows never observed · HIGH · effort M
- **Closes**: F-002, F-022, F-025
- **Target**: `.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/human-flows.json` (add the third locked flow); supporting artifacts it creates: `.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/.gate-evidence/` step-12/TC-9 transcripts, a step-11 text fix in that dir's `SPRINT.md`, and lane-spec green captures under `.tmp/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/e2e-evidence/`
- **Now**: steps 12/13/16 and the 3/11/12 claims are recorded pass via two flow replays that never observe their documented observables; the outage branch (TC-9/12) and the unfurl-head lane have no executed capture.
- **Change to**: (a) execute step 12 as written — stop Worker, `rm -rf packages/web/.wrangler/state`, restart, capture the `x-holocron-cache: MISS` then repeat-curl `HIT` transcripts into `.gate-evidence/`; (b) run `opengraph-image-route.spec.ts` once with the origin stopped and attach the 502-no-store green capture; (c) capture green runs of `unfurl-head.spec.ts` + `opengraph-image-route.spec.ts` into the evidence tree; (d) add a third locked flow in `human-flows.json` replaying those two lane specs mapped to steps 3/11/12; (e) make step 11 self-contained by re-deriving `$OG` in its text. Steps 13/16 visual claims: the captured PNGs already in the tree are the artifact — note the human-attestation basis in GATE-RESULTS.md (CHG-004 adds the machine oracle).
- **Verify**: re-run `verify-gate-evidence.sh` recomputation over the sprint — it must fail while any step's evidence remains flow-only substitution, and pass 18/18 on the new evidence.

### CHG-004 — Give the card lane real oracles: hero identity, composition pixels, non-ASCII · HIGH · effort M
- **Closes**: F-008, F-009, F-021
- **Target**: `packages/web/app/(public)/d/[token]/opengraph-image/route.ts` (one `headers.set` in composeCardResponse); `packages/web/e2e/sprint-04/og-card-variants.spec.ts`
- **Now**: hero identity and visual composition have zero automated oracles; `resolveHero` can silently degrade and every test stays green.
- **Change to**: stamp `x-holocron-hero: <assetId|none>` on the card response; in the spec assert it equals the figures page's first `/d/share-e2e-figures/assets/` src and is `none` on the plain card. Add a canvas pixel probe (`page.goto(cardUrl)` → `getImageData` corner + center) asserting the sampled pixels equal `OG_TOKENS.colours.background` (catches white-field/cover regressions). Add one non-ASCII-titled token case asserting the PNG contract still holds.
- **Verify**: run `og-card-variants.spec.ts` green; then once, as a mutation check, return `null` from `nominateHeroAsset` — the hero assertion must FAIL (today the whole suite stays green under that mutation).

### CHG-002 — Bound the revoked card's cached life · MEDIUM · effort S
- **Closes**: F-003
- **Target**: `packages/web/app/(public)/d/[token]/opengraph-image/route.ts:L52`
- **Now**: versioned entries cache `public, max-age=31536000, immutable`; a card cached while live keeps serving its title after revocation for a year.
- **Change to**: minimum: drop the versioned max-age to `≤86400` (keeps `immutable` semantics within a day). Better (after CHG-001): purge the token's versioned entries on the withdraw path, or key the immutable entry on the content-derived value CHG-001 introduces.
- **Verify**: cache a card, set the doc `is_public=false`, re-fetch the versioned URL — the title card must stop serving within the new bound (fails today with 31536000).

### CHG-006 — Pin the updatedAt and title oracles outside the seam · MEDIUM · effort S
- **Closes**: F-013, F-014
- **Target**: `packages/platform/src/cli/__tests__/seed-e2e.test.ts:L750-756` — two further edits in the same file at lines 1048 and 1054
- **Now**: served-JSON `updatedAt` and the locked titles are only pinned by the manual gate or by the same module the seed consults.
- **Change to**: in `FIX-SEED-ASSET-PATHS` (already fetches `/article/share-e2e-figures` as JSON) add `expect(article.updatedAt).toMatch(/^20\d{2}-\d{2}-\d{2}T/)`; at `:1048`/`:1054` assert `toBe('Edge Inference Cost Curves')` / `toBe('Usage-based billing rollout')` directly (keep the `e2eDerivedTitle` equality as a second line).
- **Verify**: temporarily drop the GREATEST column / typo a literal — the suite must FAIL (today it passes both mutations).

### CHG-007 — Make the verify claims reproduce at HEAD · MEDIUM · effort S
- **Closes**: F-004
- **Target**: `packages/web/scripts/verify-server-only.mjs`, `verify-share-token-boundary.mjs`, `verify-worker-runtime.mjs`, `verify-hostile-public-boundary.mjs:311`; `packages/web/.next/types` (regenerate); `packages/web/README.md` (one line)
- **Now**: `pnpm lint` fails (6 biome errors, pre-sprint files) and `typecheck` exits 2 on stale mixed-generator `.next/types` at the exact sprint-complete tree.
- **Change to**: `pnpm exec biome check --write` on the four `verify-*.mjs`; delete `.next/types` and regenerate with ONE generator (`pnpm --filter @holocron/web exec next typegen` or a fresh build) — record which in the README; re-run lint + typecheck at HEAD. This also settles PLAT-010's disclosed LEFTHOOK=0 TS2322s (inference/budget-ledger.ts, telemetry.ts): fix what surfaces.
- **Verify**: `pnpm --filter @holocron/web lint && pnpm --filter @holocron/web typecheck` both exit 0 at HEAD.

### CHG-009 — Answer render failures calm: materialize before headers/stamp · MEDIUM · effort S
- **Closes**: F-010
- **Target**: `packages/web/app/(public)/d/[token]/opengraph-image/route.ts:L318-349` (composeCardResponse)
- **Now**: @vercel/og renders lazily inside the stream, so the guarded catch cannot see satori/resvg failures; a break emits a broken 200 carrying immutable headers + a cache stamp.
- **Change to**: materialize the render inside the guarded path — `const bytes = await new Response(renderCard(...).body).arrayBuffer()` — then build the Response from `bytes`, stamp `x-holocron-cache`, and only then attach the immutable pair; failures now hit the existing 502 no-store branch with no stamp.
- **Verify**: point the font bytes at garbage in a scratch run — the route must return 502 no-store with no `x-holocron-cache` stamp, never a 200.

### CHG-010 — Derive the cache-key version server-side · MEDIUM · effort S
- **Closes**: F-011
- **Target**: `packages/web/app/(public)/d/[token]/opengraph-image/route.ts:L159-164`
- **Now**: the cache key embeds the request's `?v` verbatim — client-chosen keys force renders and grow cache cardinality on an ungated route.
- **Change to**: after fetching the article, build the cache key's version component from the server-fetched `updatedAt` (post-CHG-001, the real value); keep `?v` presence-only for the immutable-vs-60s header selection.
- **Verify**: two requests differing only in `?v` for the same doc produce one cache entry — the second reports `x-holocron-cache: HIT` on the first's key (fails while the key is request-derived).

### CHG-012 — Cap the hero read · MEDIUM · effort S
- **Closes**: F-005
- **Target**: `packages/web/app/(public)/d/[token]/opengraph-image/route.ts:L97-101` (resolveHero; the second call site at lines 273-279 gets the same cap)
- **Now**: the whole origin asset is buffered uncapped before satori (workerd 128MB ceiling; oversized hero → Error 1102; SVG hero → uncached 502 per request).
- **Change to**: bounded reader (~8MB) + reject non-`image/*` content types before buffering; beyond the cap or wrong mime, degrade to the no-hero variant (the route's existing calm path).
- **Verify**: seed a >8MB "figure" in a scratch run — card still renders 200 PNG as the no-hero variant; never a 502/1102.

### CHG-005 — Encode the version parameter · LOW · effort S
- **Closes**: F-007
- **Target**: `packages/web/lib/public-reader/unfurl.ts:L184`
- **Now**: `?v=${updatedAt}` is interpolated un-encoded.
- **Change to**: `` const imageUrl = `${origin}/d/${token}/opengraph-image?v=${encodeURIComponent(updatedAt)}`; ``
- **Verify**: `unfurl-head.spec.ts:236-243`'s `?v=` byte-equality cross-check still green with the encoded form asserted.

### CHG-008 — Sprint-record honesty notes · LOW · effort S
- **Closes**: F-012, F-015
- **Target**: `.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/PLAT-011-retitle-the-two-unfurl-fixtures-to-the-locked-scenarios-lite.md` (declared-deviation note); the implementation-notes block lands in the sibling task file in the same directory, READ03-004-the-dtokenopengraph-image-route-handler-imageresponse-under.md
- **Now**: the vinext-check MUST clause has no recorded verdict; PLAT-011's doc-12 opener literal is fiction with no recorded deviation.
- **Change to**: append to READ03-004 an implementation-notes block: the `npx vinext check` verdict, its captured output path, and why the direct `@vercel/og` import was taken. Append to PLAT-011 a declared-deviation line: doc 12 carries the markdown-reading fixture opener, not "Seeded e2e document #12…" (since PLAT-002); the test asserts the real opener.
- **Verify**: the notes exist and quote captured output / the real opener — grep-able in both task files.

### CHG-011 — Don't proxy readers to foreign hosts · LOW · effort S
- **Closes**: F-020
- **Target**: `packages/web/lib/document-body/resolve-asset-src.ts:L13-16`
- **Now**: absolute `https?://` srcs pass through verbatim; forwarded readers fetch third-party hosts from a Holocron-branded page.
- **Change to**: return `null` for absolute srcs outside the deployment origin (caller already degrades to no-image), mirroring the card's degrade-to-no-hero rule.
- **Verify**: a doc with an external image renders the page with no request to the foreign host (degraded placeholder), card and internal assets unaffected.

### CHG-013 — Terminate sentences only on whitespace boundaries · LOW · effort S
- **Closes**: F-018
- **Target**: `packages/web/lib/public-reader/unfurl.ts:L108-128`
- **Now**: a decimal `.` can terminate the window and a mid-word 200-char cut passes every oracle.
- **Change to**: accept a terminator only when followed by whitespace or end-of-window; note the 60-char floor as fixture-pinned. (testq's matching-oracle follow-up: a 3-case unit test on `sentenceBoundedDescription` — fold into the same commit.)
- **Verify**: 3-case unit check: 250-char single sentence, decimals inside the window, exactly-60 boundary — cuts land on whitespace, never mid-word.

### CHG-014 — Import the shared head helpers, delete the copies · LOW · effort S (advisory shrink)
- **Closes**: F-019
- **Target**: `packages/web/e2e/sprint-04/unfurl-head.spec.ts:L26-66`
- **Now**: ~45 lines duplicate `e2e/fixtures/unfurl-head.ts` exports.
- **Change to**: delete the local helpers; import `SLACKBOT_UA`/`countMeta`/`extractMetaContent`/`extractPageDatetime`/`resolveWorkerBaseUrl` from `../fixtures/unfurl-head` (keep `ORIGIN_URL` local).
- **Verify**: `unfurl-head.spec.ts` green after the swap.

### CHG-015 — Tighten the gate-flow specs' oracles and labels · LOW · effort S
- **Closes**: F-016, F-017
- **Target**: `packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts:L110-127` — plus the two same-class edits in `packages/web/e2e/sprint-04/opengraph-metadata.spec.ts` at lines 159 and 162
- **Now**: content-type asserted `/^image\//` where the gate says `image/png`; two `test.step` labels cite the wrong gate steps.
- **Change to**: tighten both content-type matchers to `/^image\/png/`; correct the label strings (PNG-decode = step 7's contract; CARDS-DIFFER = step 15).
- **Verify**: an `image/jpeg` scratch response fails the tightened matcher; labels grep correct.

### Not fixable in this artifact
- F-006 — NO-CHANGE: upstream — host-header reflection into og:url/canonical is structurally closed by Sprint 06's PUBLIC_DOCS_ORIGIN cutover (both seats defer to it; interim exposure is harness-only) — owner: Sprint 06 (web-client roadmap).
- F-023 — NO-CHANGE: upstream — `stripMarkdownToProse` keeps link LABELS (`unfurl.ts:90`), so a label-borne payload would reach prose; inert today (serializer escapes, corpus lacks the form) — owner: platform seed owner (extend the hostile corpus if a stronger oracle is wanted).
- F-024 — NO-CHANGE: upstream — PUBLIC_DOCS_ORIGIN's workerd wiring (module-scope `process.env` read under vinext) is unproven; must be proven inside the built Worker before Sprint 06 relies on it — owner: Sprint 06 (cloudflare seat).
- F-026 — NO-CHANGE: informational — titleless documents emit no og:title (vinext skips falsy content). Accepted degradation; note if a titleless doc class ever ships.
- (title collision, mastra LOW-3) — NO-CHANGE: upstream — docs 12 and 18 share the title `Edge Inference Cost Curves`; standing rule is token-keyed lookups only (verified: current specs navigate by token) — owner: web-client sprint policy.

## Agent Reports (Summary)

- **nextjs-reviewer**: READ03-001 all ACs PASS, zero stubs, derivation real, RED evidence real; 6 findings (lint/typecheck claims don't reproduce, `?v=` encoding, host reflection, description terminator, helper duplication, missing lane capture). Full AC table + fakeability audit delivered.
- **cloudflare-workers-reviewer**: route REAL (compiled chunk carries OGCard/ImageResponse; wasm bundled; fonts inlined; cache calls awaited); 11/14 ACs+TCs PASS, TC-5/9/12 PARTIAL (outage branch never executed, purge declared not observed); 7 findings incl. the inert key (high) and render-failure 200 (medium).
- **mastra-reviewer**: PLAT-010/011 PASS with caveats; zero stubs; GREATEST is real SQL, retitle seam single-site, golden corpus content-only; 1 HIGH (updatedAt misses edit paths), 2 MEDIUM oracle gaps, 3 LOW.
- **security-reviewer**: escaping verified against the live vinext serializer (no attribute breakout), token grammar closes injection, hostile corpus contained; vector 5 FAIL (inert key), vector 6 PARTIAL (cached card outlives revocation); 2 MEDIUMs, rest LOW/INFO.
- **test-quality-reviewer**: NEEDS_FIXES — oracles STRONG for title/description/PNG/cache-literals/CARDS-DIFFER (token-parity ships its own mutated-copy negative controls); hero identity + composition NO_ORACLE; gate evidence is projection, not observation; 0 mutants executed (read-only mandate), static assertion analysis with cited lines.

## Metadata

- **Agents**: nextjs-reviewer (Read, Bash, Glob, Grep, Task), cloudflare-workers-reviewer (Read, Bash, Glob, Grep, Task), mastra-reviewer (Read, Bash, Glob, Grep, Task), security-reviewer (Read, Grep, Glob), test-quality-reviewer (Read, Bash, Glob, Grep) — standing seat ran implemented-mode; mutation probing was static-assertion analysis per read-only dispatch mandate.
- **Confidence Framework**: HIGH (3+ agents), MEDIUM (2 agents), LOW (1 agent)
- **Gate pre-check [2.5]**: clean — no skill-emitted auto-findings. All 18 gate entry points exist as documented; every oracle resolves in source (seed literals paired per token at `seed-e2e.ts:64-66,166-167`; `updatedAt` projection `article.ts:26`; `?v=` key `unfurl.ts:184`; route literals `route.ts:52,58-59`; freeze fixture sha present; e2e spec names match gate greps). `gate-results.json` verdict pass 18/18, fresher than the newest sprint source commit, recomputed by `verify-gate-evidence.sh` with zero discrepancies. (The projection-loss defect in that evidence is F-002, an agent finding — the recompute honestly verified what the flows observed.)
- **dropped_out_of_scope**: 0 over-engineering findings dropped by the scope lock
- **changes_recommended**: 15 CHG entries (from 26 findings — the set consolidated; route.ts edits are distinct root causes on non-overlapping lines)
- **no_change_upstream**: 5 findings (F-006, F-023, F-024, F-026, title-collision note)
- **Report gate**: PASS 6/6 via check-report.sh
- **Report Generated**: 2026-09-09T21:33:48Z
- **Duration**: ~40m (5 parallel seats; review dispatch to consolidation)
- **Next Steps**: [Remediate findings — CHG-001/003/004 are the blockers | Approve | Request clarification]
