# FIX-EDGE-006-1 evidence — cycle 1

Task: replace the cache-fill same-zone self-fetch (real-edge error 1042) and
gate `caches.default` admission to app renders only. Proof target: the REAL
preview Worker `https://holocron-web.justin-d51.workers.dev` (workers.dev,
unrouted; the custom hostname belongs to EDGE-007).

## red/ + cycle-1/red/ — the 1042 failure, live

Captured BEFORE the fix, against the then-deployed EDGE-006 preview:

- `cycle-1/red/headers-1.txt` + `body-1.txt` — GET
  `/d/<real circulating token mcp-f…>` (token from EDGE-006's
  `zone-baseline.json`): HTTP 404, `content-type: text/plain; charset=UTF-8`,
  the full 60 s cache pair, `x-holocron-cache: MISS`, body exactly
  `error code: 1042` (17 bytes).
- `cycle-1/red/headers-2.txt` + `body-2.txt` — immediate repeat seconds
  later: same interstitial served as `cf-cache-status: HIT` +
  `x-holocron-cache: HIT`. The poisoned entry was in BOTH cache layers.
- `red/fix-edge-006-1-ac1-response.json` + `red/fix-edge-006-1-ac2-repeat.json`
  — the test artifact itself failing against the same unfixed deploy (bun
  test: 0 pass / 2 fail).

## green/ — the fix, live

`CLOUDFLARE_EDGE_IT=1 FIX_EDGE_006_CYCLE=green bun test
packages/web/e2e/sprint-06/fix-edge-006-1-self-fetch.test.mjs`
→ 2 pass / 0 fail. The test first runs `deploy:preview` from this worktree
(deploy Version `8ff51be4-3b23-47b1-bc41-d58f65cd5808`) and asserts from the
deploy output that the `env.SELF (holocron-web)` service binding rode the
deploy. Observed (from a fresh PoP, cf-ray …-SLC):

- AC-1: 502, `content-type: text/plain; charset=utf-8`,
  `cache-control: no-store`, NO `x-holocron-cache` stamp, body
  `Public document render failed: the origin is unavailable.` — the app's OWN
  fail-closed branch, reached THROUGH the self binding: the inner render ran
  (its error-boundary stream was sniffed and downgraded by
  `assertDocumentRenderFidelity`, which only executes for requests carrying
  INNER_RENDER_HEADER). The 1042 interstitial appears nowhere. Per the task's
  AC-1, the document hop fail-closing is acceptable while FIX-EDGE-006-2 (the
  production origin serving JSON to `Accept: application/json`) is pending.
- AC-2: immediate repeat within the TTL — identical 502/no-store/no-stamp.
  Nothing entered either cache layer; no HIT carried fresh 60 s headers.

Note on the first GREEN attempt (not retried-away): the test fetched
immediately after deploy and observed the previous version from a stale PoP
(cf-ray …-DEN, 1042). The test now tolerates only that propagation window:
bounded retries with every attempt recorded in `propagationAttempts`; a
genuine 1042 persists across all of them and fails.

## Scope extension — canonical-origin pinning (EDGE-005 AC-2 folded in)

The cache-fill target and the `caches.default` key are additionally PINNED to
the bindings-backed `PUBLIC_DOCS_ORIGIN` var, because the request's own origin
is attacker-controlled via the `Host:` header. Measured pre-fix on real
workerd (raw-socket probes, in-session: legit MISS → spoofed MISS): a spoofed
Host produced a SECOND fill under a SECOND cache partition for a document the
legit host had just cached.

Post-fix, same probe (`ac-edge005-ac2-substance.json`):

- `fragmentation`: legit MISS → spoofed **HIT** → legit HIT — one partition,
  keyed on the canonical origin, never the request's Host.
- `headInvariance`: byte-identical head blocks; rel=canonical is the absolute
  literal `https://docs.holocrnlib.com/d/…`; `evil.example` appears nowhere in
  the spoofed body.
- `protoReflection`: hostile `x-forwarded-proto: javascript` answers 200,
  `javascript:` never appears in the head, canonical still https-rooted —
  the fill stamps the pinned origin's own protocol, so the client's
  forwarded-proto never reaches the render.

EDGE-005's `canonical-origin.spec.ts` AC-2
(`head-is-invariant-under-host-spoofing`, run READ-ONLY from the READ06-001
worktree against this Worker): Case 1 — spoofed Host yields byte-identical
heads with the literal canonical — PASSES. The test as a whole still reports
one failure at canonical-origin.spec.ts:306, which is a SPEC API artifact,
not worker behavior: `expect(response.status, …)` reads Playwright
APIResponse's `status()` METHOD (received `[Function status]`), so that line
can never pass against any worker. The proto step's substance is asserted
green above. One-line remedy for the spec's owner: `response.status` →
`response.status()` at line 306.

## Local legs (worktree-local proof)

Stack: real Postgres (`holocron_nonprod`, seeded), real Hono platform origin
(127.0.0.1:4211, request-log channel ON at the platform default path), built
vinext Worker under `wrangler dev --local` (127.0.0.1:8878) carrying the
`env.SELF` service binding. Two managed `pnpm e2e:web` logs are retained:
`harness-run.log` (owned-origin boot: its verify gates — public-cache
document-200, public-privacy, hostile-boundary document-traversal,
worker-runtime missing-static-404 — all PASS through the binding-filled
render path; its two failing specs were the lane's origin request-log path
wiring, see below) and `harness-run-external5.log` (external-origin boot:
ALL verify gates plus playwright reached with every gate green). The two
lane-wiring issues diagnosed on the way, neither product behavior: the
harness's managed origin writes its request log to the run-scoped observation
path while the sprint-05 spec reads the platform default path, and the
ambient `HOLO_KEY_MCP` diverged from the operator origin's.

- `ac3-sprint-05-floors.log` — AC-3: both sprint-05 floor specs, untouched,
  chromium project: **5 passed / 0 failed** (UC-READ-05 withdrawn page,
  UC-READ-05 withdrawn 404 cached at the edge, EDGE-004 cache pair,
  EDGE-004 byte-stable MISS→HIT public surface, EDGE-004 accounting channel
  calibrated). `git status` shows zero modifications under
  `packages/web/e2e/sprint-05/`.
- `ac4-verify-document-200.log` … — AC-4, the public-cache contract, all five
  `verify-public-cache.mjs` cases, exit 0 each:
  `document-200` (exact cache pair + real HTML), `document-404` (withdrawn
  404 caches), `public-privacy` (no Set-Cookie / no Vary),
  `cache-state-observable` (cold-key fill `MISS` → repeat `HIT`,
  SHA-256-identical bodies — the fill render rode `env.SELF` and the inner
  render carried INNER_RENDER_HEADER, proven by the byte-stable normalized
  withdrawn surface and the fidelity path), and
  `origin-502-and-public-matcher` (dead-origin worker on :8899 → 502
  no-store, no CDN policy, no cache-state claim, and the immediate repeat
  NOT served from cache — the admission gate holds on the outage path too).

## Fix under test

- `packages/web/proxy.ts` — fill rides `env.SELF` when present (plain fetch
  fallback only when the binding is unconfigured); cache admission requires
  an app render content type (`text/html` / `text/x-component`), so a 200/404
  edge interstitial classifies transient (no-store, no stamp) and can never
  poison the public cache. Sprint-05's withdrawn `text/html` 404 floor is
  untouched.
- `packages/web/wrangler.jsonc` — the self service binding; `workers_dev`
  stays true, still NO routes.
