# REGATE-WEB-007 evidence bundle — re-gate of WEB-007 cache/privacy layer on post-WEB-004 main

## Verdict per case (verify-public-cache.mjs, real workerd + real Hono origin + holocron_nonprod)

| case | result | notes |
|------|--------|-------|
| document-200 | **PASS** (exit 0) | exact `Cache-Control: public, max-age=60, s-maxage=60` + `Cloudflare-CDN-Cache-Control: max-age=60`, 42251-byte rendered HTML through wrangler-local workerd on 8788 |
| document-404 | **PASS** (exit 0) | **the re-gate headline**: `/d/share-e2e-neverminted` now returns a real HTTP 404 (WEB-004's `notFound()` wiring) retaining the exact cache pair; previously RED (stub rendered 200) |
| public-privacy | PARTIAL (exit 1) | `set-cookie: absent` **holds**; `vary` clause fails with the pre-authorized KNOWN FRAMEWORK LIMITATION (vinext 1.0.0-beta.8 finalizer unconditionally stamps the RSC flight-navigation `Vary` list; the Vary set is navigation-only, nothing identity-bearing) |
| origin-502-and-public-matcher | **FAIL — new root cause, not the deferred stub cause** (exit 1) | see below |

## AC-4 (origin-502-and-public-matcher): what actually happens now

Two ordered captures, both truthful:

1. `case-origin-502-and-public-matcher.txt` — warm edge (same worker instance that
   served cases 1–3): `cf-cache-status: HIT`, TTL-valid cached 200 masks the
   outage. This is by-design `max-age=60` semantics; the case inherently
   requires a cold edge. The ORIGINAL WEB-007 run (see primary
   `.tmp/WEB-007/AC-4-deferred-capture.txt`) failed identically — the deferral
   attributed it to the stub, but this capture reproduces it post-WEB-004.
2. `case-origin-502-and-public-matcher-cold.txt` — cold edge (fresh wrangler
   boot, `.wrangler/state/v3/cache` cleared, origin disconnected): **still
   HTTP 200, not 502.**

### Root cause (verified from bodies, headers, worker log, source)

The `/d/[token]` Server Component throws on origin connection-refused. vinext
1.0.0-beta.8's error-boundary recovery renders the `device-asleep`
`error.tsx` UI **inside an already-committed HTTP 200 stream** (worker log:
`GET /d/share-e2e-figures 200 OK`; outage body 10308 bytes containing the
error boundary vs 42251 bytes for the real document). The proxy therefore
observes `status === 200` from its inner render, applies the public cache pair
(200/404 branch), and `cache.put`s the error shell as a public document. The
verifier's repeat-fetch probe then gets `200 HIT`. Impact: during an origin
outage the anonymous public route serves (and refreshes in 60 s windows) a
cached 200 error shell; the 502/no-store guarantee in `proxy.ts` is
unreachable for any failure the framework converts to an error-boundary
render. The 502 branch only fires when the proxy's own inner fetch throws —
which the page pipeline (alive workerd) never does here.

### Bounded-impact probe

After origin recovery + TTL expiry, the route self-heals: fresh render returns
the real document and re-fills the cache (observed; body contains the ai-roi
document again).

### What this is NOT

- Not the old stub-renders-200 cause (WEB-004 landed; document-404 proves the
  real pipeline runs).
- Not the vary-class vinext finalizer limitation (that is header stamping;
  this is status-fidelity loss in error-boundary streaming).
- Not fixable within this task's scope (evidence + env only; no source edits).

## Boot & reproduce recipe (all services real, booted from this worktree root)

1. Deps: `pnpm install --frozen-lockfile`
2. Build: `pnpm --filter @holocron/web build:worker` (vinext build)
3. Origin (real Hono, private port 4117 — canonical 4111 is the operator's
   live `holo.ts service:up`, untouched):
   `DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod PORT=4117 HOLO_SECRETS_PATH=<operator secrets> bun packages/platform/src/index.ts`
   (trust-auth loopback URL per platform convention; read-side only, NO seeds
   run — the orchestrator-managed nonprod fixture already contains
   `share-e2e-figures`; `share-e2e-neverminted` is 0 rows.)
4. Worker (canonical 8788 — free): from `packages/web`,
   `npx wrangler dev --local --port 8788 --env-file ../../.tmp/REGATE-WEB-007/dev-vars.env`
   (dev-vars.env carries local-only NON-SECRET ORIGIN_BASE_URL +
   dummy CF Access tuple exercising the boundary, pattern per WEB-006).
5. Cases 1–3 with origin up:
   `VERIFY_ORIGIN_URL=http://127.0.0.1:4117 node packages/web/scripts/verify-public-cache.mjs --case <case>`
6. Case 4: stop origin (port verified closed), for the cold variant also stop
   the worker, `rm -rf packages/web/.wrangler/state/v3/cache`, reboot worker,
   run the case.
7. Teardown: all listeners terminated after capture; poisoned cache entry
   cleared; no operator process touched (4111 listener = operator's service,
   pid 87547, left alone).

## Files

- `case-document-200.txt`, `case-document-404.txt`, `case-public-privacy.txt`,
  `case-origin-502-and-public-matcher.txt`,
  `case-origin-502-and-public-matcher-cold.txt` — full verifier outputs.
- `verification-summary.json` — machine-shaped per-case results (harvest
  equivalent; TASK_ID=REGATE-WEB-007).
- `origin-4117.log`, `origin-4117-restart.log` — origin boot logs.
- `worker-8788-log-excerpt.txt` — wrangler log excerpt (full 511 KB logs kept
  on disk untracked: `worker-8788.log`, `worker-8788-cold.log`).
- `dev-vars.env` stays untracked (boot env, dummy values); `nonprod-url` stays
  untracked and 0600 (derived connection string — never committed).
