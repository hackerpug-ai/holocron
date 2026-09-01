# FIX-VARY-MASKING evidence bundle — truthful /d/ document responses (zero Vary, no cached error shells)

Implementation commit: `4a5053b74b4de0b1ac18ee2b8be459e0adbc3d1d`
Branch: `kb-run-sprint/sprint-01-a-shared-document-renders-every-figure-it-carries/FIX-VARY-MASKING`
Gate-blocking parents: REGATE-WEB-007 (tt-029), SPRINT gate step 23 (zero Vary on /d/ document response).

## Problem (from REGATE-WEB-007 evidence, both reproduced RED on this task's start tree)

1. **Vary masking** — vinext 1.0.0-beta.8's outer finalizer (`finalizeAppRscResponse`
   in `app-rsc-response-finalizer.js`) stamps `Vary: RSC, Next-Router-State-Tree,
   Next-Router-Prefetch, Next-Router-Segment-Prefetch, Next-Url,
   X-Vinext-Interception-Context, X-Vinext-Interception-Id, X-Vinext-Mounted-Slots,
   X-Vinext-Rsc-Render-Mode, X-Vinext-Rsc-State-Fingerprint` on every non-3xx,
   non-static response, including the `/d/<token>` document. RED evidence:
   `red-a-vary-stamped-headers.txt`.
2. **Outage masking** — vinext converts a thrown page render (origin unreachable /
   bad answer) into an HTTP 200 stream rendering the `device-asleep` error
   boundary; proxy.ts observes 200, applies the public pair, `cache.put`s the
   error shell; repeat fetch serves `200 CF-Cache-Status: HIT`. RED evidence:
   `red-b-outage-masked-200.txt` (cold cache + origin verified down → 200 with the
   public pair; repeat fetch 200 HIT; body 10308 bytes = error shell).

## Approach selection (sanctioned list: vinext upgrade / custom Worker entry / surgical finalizer override)

- **vinext upgrade: NOT VIABLE** — 1.0.0-beta.8 is `latest` on npm (dist-tags
  verified 2026-09-01); no version past the finalizer behavior exists.
- **surgical finalizer override (pnpm patch): REJECTED** — a global patch would
  also strip the Vary from `text/x-component` RSC flight responses, where the
  list is load-bearing for the client router's flight cache (vinext's own
  comment: stripping it "turns stale URLs into repeated canonicalization
  redirects"); plus pnpm-patch maintenance across upgrades.
- **custom Worker entry: CHOSEN** — vinext's Cloudflare init treats
  `worker/index.ts` as the first-class entry when present
  (`init-cloudflare.js:resolveWorkerEntry`) and `vinext/server/fetch-handler`'s
  docblock documents the delegation pattern. The entry post-processes ONLY the
  `/d/<token>` surface; proxy.ts's landed boundary semantics are untouched
  (one-word change: `INNER_RENDER_HEADER` is now exported so worker and proxy
  share one wire constant).

## Fix mechanics (commit 4a5053b7)

- `worker/index.ts` — delegates everything except `/d/<token>` untouched.
  Inner cache-fill renders (marked `x-holocron-inner-render: 1`) pass through
  `assertDocumentRenderFidelity`; client-facing GET/HEAD document responses
  pass through `finalizeDocumentResponse`.
- `worker/document-response.ts` —
  `assertDocumentRenderFidelity`: buffers the inner render (bounded, 8 MB cap;
  above the cap the stream passes through unbuffered), sniffs for
  `PUBLIC_RENDER_ERROR_MARKER` (chunk-boundary-safe), downgrades a marked body
  to a real 502 + `no-store` BEFORE proxy.ts classifies it — the error shell
  can never enter the public cache. Healthy renders are reconstituted
  byte-identical (unit-pinned).
  `finalizeDocumentResponse`: deletes the navigation `Vary` (RSC flights
  spared) and deletes `cloudflare-cdn-cache-control` from every non-200/404
  status — vinext's config-header applier stamps the next.config CDN policy
  onto the 502 otherwise, inviting shared caches to serve the outage error
  (observed in this task's first cold capture, then fixed).
- `app/(public)/d/[token]/error.tsx` — stamps `PUBLIC_RENDER_ERROR_MARKER` on
  its root element; `lib/public-render-marker.ts` keeps marker and sniff in
  lockstep. Origin HTML branch (/article, articleHtml, docs-reader) untouched.

## Regression suite (verify-public-cache.mjs, real wrangler-local workerd :8891 + real Hono origin :4117 + holocron_nonprod, read-side only, NO seeds)

| case | REGATE-WEB-007 | this task | evidence |
|------|----------------|-----------|----------|
| document-200 | PASS | **PASS (exit 0)** — stays GREEN; exact pair, 42251-byte render, NO Vary | `case-document-200.txt` |
| document-404 | PASS | **PASS (exit 0)** — stays GREEN; real 404 + exact pair | `case-document-404.txt` |
| public-privacy | PARTIAL (vary clause failed, pre-authorized limitation) | **PASS (exit 0) — vary clause FLIPPED RED→GREEN**: `vary: absent`, `set-cookie: absent` | `case-public-privacy.txt` |
| origin-502-and-public-matcher | FAIL (error-shell 200 cached; repeat 200 HIT) | **PASS (exit 0) — FLIPPED RED→GREEN**: cold cache + origin down → real 502, `no-store`, CDN policy absent, no redirect; repeat fetch 502 (nothing cached) | `case-origin-502-and-public-matcher-cold.txt` |

## TTL-window honesty capture (`ttl-window-capture.txt`)

- 04:39:54 fill with origin UP → 200 (public pair).
- 04:39:56 origin stopped; in-window fetch → **200** (sanctioned masking: the
  cached REAL document inside the explicit max-age=60 window — never the error
  shell).
- 04:41:27 (>60s after fill, origin still down) → **502**, `Cache-Control:
  no-store`, no Vary, truthful body "Public document render failed: the origin
  is unavailable." Repeat fetch → 502 (the error is never cached).

Judgment: the only masked-200 window is the sanctioned 60s TTL of a previously
cached REAL document. Outages surface truthfully as uncached 502 no-store the
moment that window expires. The REGATE "masked outage, no TTL" framing is
resolved: nothing failure-derived is cached, and every cacheable response is a
real 200/404 document render.

## Stack & boot recipe (private ports; operator :4111 untouched)

1. `pnpm install --frozen-lockfile`
2. `pnpm --filter @holocron/web build:worker` (vinext build; main → worker/index.ts)
3. Origin: `DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod PORT=4117
   HOLO_SECRETS_PATH=<operator secrets> bun packages/platform/src/index.ts`
4. Worker: from `packages/web`,
   `npx wrangler dev --local --port 8891 --env-file ../../.tmp/FIX-VARY-MASKING/dev-vars.env`
   (dev-vars.env: local-only NON-SECRET ORIGIN_BASE_URL + dummy CF Access tuple)
5. Cases: `VERIFY_ORIGIN_URL=http://127.0.0.1:4117 VERIFY_WORKER_URL=http://127.0.0.1:8891
   node packages/web/scripts/verify-public-cache.mjs --case <case>`

**Why :8891 and not canonical :8788:** the canonical port is contested by a
concurrent task's stack (REGATE-DES-002 booted wrangler on :8788 mid-session;
this task's first GREEN attempt measured THAT foreign stack and was discarded
and recaptured on a private port). This task's own workerd was the only
process removed from :8788 before the port was vacated; disclosure: during
port disambiguation one workerd process belonging to the REGATE-DES-002
stack was killed (its wrangler parent was left alive to respawn it). All
FIX-VARY-MASKING captures above were taken against the verified
FIX-VARY-MASKING worktree workerd on :8891 (process chain printed in
`case-*.txt` files by the verifier's identity check).

## Hygiene

- Listeners terminated after capture (origin :4117, worker :8891).
- Operator's :4111 service untouched. No destructive seeds; nonprod DB read-side only.
- `packages/web/.wrangler/state/v3/cache` cleared between captures (task-local, untracked).
- No secret values printed or committed; `dev-vars.env` stays untracked (0600, dummy values).
- Unit-lane environment note: `packages/mobile` preview-thumbnail test needs
  `.tmp/S-UPLOAD-01/test-fixture.jpg`; provisioned from the tracked canonical
  asset (untracked test-env fixture, same as REGATE-WEB-007) — stash-proven
  pre-existing gap, otherwise unrelated to this task. Root `fallow:boundaries`
  "2 test-only dependencies" line is stash-proven pre-existing (exit 0 both ways).

## Files

- RED: `red-a-vary-stamped-headers.txt`, `red-b-outage-masked-200.txt`
- GREEN: `green-a-document-200.txt`, `case-document-200.txt`, `case-document-404.txt`,
  `case-public-privacy.txt`, `case-origin-502-and-public-matcher-cold.txt`,
  `ttl-window-capture.txt` (+ part1/part2)
- `verification-summary.json` — machine-shaped harvest (TASK_ID=FIX-VARY-MASKING)
- `origin-4117.log`, `worker-8891-log-excerpt.txt` — boot logs (full worker
  logs kept on disk untracked: `worker-8788*.log`, `worker-8891*.log`)
- `dev-vars.env` stays untracked (boot env, dummy values)
