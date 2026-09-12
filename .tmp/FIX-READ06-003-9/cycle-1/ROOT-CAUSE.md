# FIX-READ06-003-9 — root cause: EDGE-007's `routes` entry makes `wrangler dev` rewrite `request.url`, so the unbound posture's cache fill escaped loopback

Cycle 1 · diagnosed live against a held managed stack (`--hold`, `node scripts/e2e-web.mjs`,
`DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod`) with the unbound instance probed
directly and its workerd span trace read through wrangler 4.127.1's local explorer API.

## Symptom

`EDGE-005/absent-binding-falls-back-to-the-serving-request` (`canonical-origin.spec.ts:357`)
fails fast in both projects at the guard `expect(response.status()).toBe(200)` —
"the document answers 200 while unbound". Fast = the withdrawn 404 rendered in ~1s and was
then served from the instance's private Cache API in 3–4 ms (retries).

## Mechanism (evidence-anchored)

1. EDGE-007 added `"routes": [{ "pattern": "docs.holocrnlib.com", "custom_domain": true }]`
   to `packages/web/wrangler.jsonc` (wrangler.jsonc is the ONLY product-surface delta between
   the last green commit of this spec — 3ef7944c7, Gate 7b's landing — and HEAD; the spec file
   itself and the harness Gate 7b region are byte-identical across that range).
2. `wrangler dev --local` (4.127.1) applies configured routes to local requests: the unbound
   worker's span trace records the OUTER invocation as
   `url.full = "http://docs.holocrnlib.com/d/share-e2e-figures"` even though the client dialed
   `127.0.0.1:<port>` (captured via
   `POST /cdn-cgi/local/explorer/api/local/observability/query`, spans output below).
3. On the unbound posture `canonicalDocumentOrigin()` is null (the `--var PUBLIC_DOCS_ORIGIN:`
   neutering still works — confirmed: the fill URL was `http://`, the config literal is
   `https://`), so `proxy.ts`'s fill falls back to `request.url` — the rewritten production
   hostname. The fill therefore performed a REAL remote fetch:
   `url.full = "http://docs.holocrnlib.com/d/share-e2e-figures"` with a production
   `cloudflare.ray_id: a3a06e832d0e1f2e-DEN`, which answered **404** for the e2e fixture token
   (production's docs.holocrnlib.com is now holocron-web per EDGE-007 and has no such token).
4. `fetchPublicDocument` maps origin 404 → `not-found` → `notFound()` → the withdrawn page at
   HTTP 404. Guard: `the document answers 200 while unbound` fails. The 404 is `text/html`,
   so it legitimately entered the instance's private `caches.default` (spans show the
   `__public-cache` MISS put followed by HITs) — hence the sub-second repeat failures.
5. The BOUND instance is unaffected: its fill rides the `SELF` service binding (URL host
   irrelevant) and its head derives from the binding, which is why only AC-3 regressed.

This also means the pre-fix "unbound" stack was not honestly binding-less: wrangler presented
it under the production route identity and let its fill reach production. The fix below makes
the posture genuinely loopback-and-binding-less.

## Fix (harness Gate 7b boot region only — no product surface touched)

The Gate 7b boot now derives its own dev config from `packages/web/dist/server/wrangler.json`
(the BUILT redirect target wrangler actually loads, present because the bound boot at Gate 4
already ran `build:worker`) keeping `name/main/compatibility_*/rules/no_bundle/assets` with
`main` and `assets.directory` rewritten to absolute paths, and stripping `routes`,
`workers_dev`, `vars`, `services`, and `account_id`. It is written into the run's cleared
`unbound-worker-state` dir together with a run-scoped `.dev.vars` (same provisioning body as
the bound boot — `ORIGIN_BASE_URL` + local placeholder CF tuple; wrangler resolves
`.dev.vars` relative to the config file, proven by experiment: config in `.tmp/` without a
sibling `.dev.vars` booted without any of those bindings). Boot args add
`--config <derived>`; the `--var PUBLIC_DOCS_ORIGIN:` / `--var SELF:` neutering and
`--persist-to` are unchanged.

## Experiments (cycle-1/experiment, experiment2)

- experiment (derived config, NO `.dev.vars` sibling): request.url correctly loopback
  (`http://127.0.0.1:5599/...`), but every origin hop failed closed → 502 interstitial. Proves
  (a) the derived config removes the route rewrite, (b) `.dev.vars` is config-dir-relative.
- experiment2 (derived config + provisioning `.dev.vars` sibling, port 5598):
  `GET /d/share-e2e-figures` → **200**, `rel=canonical` = `http://127.0.0.1:5598/d/share-e2e-figures`,
  `og:url` = same serving origin. The oracle's pass shape.
- bound instance (8788) same stack: `rel=canonical` = `https://docs.holocrnlib.com/d/share-e2e-figures`
  (the literal) — discrimination intact.

## Verdict

Root cause is the HARNESS boot, not the guard, not the oracle, not proxy.ts/env.server.ts, and
it is fixed inside WRITE-ALLOWED scope (harness Gate 7b region). `packages/web/wrangler.jsonc`
needs NO change (its routes entry is correct for deploy; only dev must not inherit it), so no
blocker against EDGE-007's surface is required.

## Full-run verification (AC-1)

FULL cold `pnpm e2e:web` (`DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod`,
exit code recorded in `full-run-exit.txt`, complete log in `full-run.log`, digest in
`full-run-summary.txt`):

- The Gate 7b boot ran the routes-free derived config (port 56593) and the unbound
  instance served `GET /d/share-e2e-figures 200 OK` (130ms fill, 170ms second
  project fill, 23ms cache hit).
- canonical-origin.spec.ts GREEN in BOTH projects — all three oracles, including
  `EDGE-005/absent-binding-falls-back-to-the-serving-request` (chromium 185ms,
  webkit 32ms).
- `pnpm typecheck` exit 0 (`typecheck.log`). Biome: repo `biome.json` excludes
  `scripts` and `packages/web`, so both touched/adjacent files are outside its
  scope by configuration (verified with `biome check` — "paths were provided but
  ignored").
- The run's remaining 3 failures are entirely the pre-chartered withdrawn-window
  cluster (FIX-READ06-003-7/-8's lane, both tasks still pending in this wave):
  1. `[chromium] e2e/colour-scheme.spec.ts:353` — withdrawn page surface
     (navigation race on the withdrawn page);
  2. `[chromium] e2e/sprint-05/withdrawn-edge-cache.spec.ts:349` — "the window
     holds at most one /article/share-e2e-revoked fill line";
  3. `[webkit] e2e/sprint-05/withdrawn-edge-cache.spec.ts:572` — "the calibration
     window shows exactly one new /article/share-e2e-plain line".
  None counts `/article/share-e2e-figures` (the only origin hop this task's fix
  adds back to the local origin — the one AC-3's unbound render makes), so the
  fix neither touches nor masks that lane. Suite totals: passed=183 failed=3
  skipped=0 (186 = 93 specs × 2 projects); journey pass 1/0/0.

Note on experiment artifacts: `experiment/boot-trimmed.log` +
`experiment/wrangler.unbound.json` and `experiment2/boot-trimmed.log` +
`experiment2/wrangler.unbound.json` + `experiment2/.dev.vars` carry the two
probe boots (derived config, wrangler boot head/tail, the provisioning body —
the full 534K boot logs stay uncommitted). `experiment2/.dev.vars` holds ONLY
the harness's local placeholder tuple (`local-e2e-web-client-id` /
`local-e2e-web-client-secret`, REGATE-WEB-006 precedent) and this run's loopback
origin URL — no real credential exists in this worktree.

