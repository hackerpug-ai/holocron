# EDGE-005 — cycle-1 TDD evidence

Task: `EDGE-005-bind-the-canonical-public-origin-through-the-proven-workerd.md`
Worktree: `.kb-run-sprint/worktrees/sprint-06-.../EDGE-005`
Stacks: managed harness (`node scripts/e2e-web.mjs --hold`) on the private
Postgres 18 cluster at `127.0.0.1:5499/holocron_nonprod` (created for this task
because the shared `holocron_nonprod` was being mutated by sibling agents'
long-running origins; the origin route refuses any database not named exactly
`holocron_nonprod`, hence the private cluster). Bound Worker = 127.0.0.1:8799
with `PUBLIC_DOCS_ORIGIN=https://docs.holocrnlib.com` in the run-scoped
`.dev.vars`; unbound Worker = 127.0.0.1:8798, same build, binding line absent.

## RED (pre-implementation app code, harness already binding the origin)

| File | What it shows |
|---|---|
| `red/harness-hold.log` | RED boot: all gates green, binding provisioned, 7/7 verify gates pass. |
| `red/ac2.bound.preimpl.log` | **VALUE RED (AC-2).** Pre-implementation, a `Host: evil.example` GET answers **502** (expected 200): the proxy's cache-fill subrequest `fetch(request.url)` inherits the attacker-controlled URL host and workerd classifies it `remote: true`. This is red-hat F-006 live: the request host breaks the document surface before the head is even derived. |
| `red/ac1.absent-binding.value-red.log` | **VALUE RED (AC-1 oracle strength).** Against the pre-implementation stack with the binding ABSENT, `rel=canonical href` reads `http://127.0.0.1:8798/d/share-e2e-figures` where the assertion demands the absolute literal — the oracle fails on the VALUE, proving it discriminates a frozen/absent binding. |
| `red/ac3.absent-binding.preimpl.log` | PASS pre-implementation (expected): the serving-origin fallback already existed; this test is the anti-hardcoding guard (it fails on the BOUND stack if the literal is hardcoded). |
| `red/ac1.bound.preimpl.log` | PASS pre-implementation on the bound stack. Honest finding: on THIS vinext+wrangler harness, `wrangler dev` (nodejs_compat) backs `process.env` from `.dev.vars`, so the module-scope `process.env.PUBLIC_DOCS_ORIGIN` read happens to produce the right VALUES locally. The task's RED premise ("the head falls back to the harness origin") does not reproduce locally; the deletion is nonetheless the task's deliverable because the mechanism is value-equivalent only under local dev and is the unproven mechanism red-hat F-024 rejects for production. |

## GREEN (post-implementation)

| File | What it shows |
|---|---|
| `green/harness-hold.log` | GREEN boot: seed 19/6, build, worker ready, all gates green. |
| `green/ac1-canonical-origin.green.log` | **AC-1 GREEN — 1 passed.** Cold first render: `rel=canonical`, `og:url`, `og:image` all rooted at `https://docs.holocrnlib.com`; warm second token byte-identical prefix; zero canonical-surface loopback URLs; zero `PUBLIC_DOCS_ORIGIN` literals in `/_next/` client assets. |
| `green/ac2-host-spoof.green.log` | AC-2 **fails at the spoofed-Host step: 502 vs 200** — see Blockers. The failure is in `packages/web/proxy.ts`'s cache-fill (`fetch(request.url)` + host-derived `cacheKeyRequest` origin), which is outside this task's WRITE-ALLOWED files and outside this change's reach. The `X-Forwarded-Proto: javascript` sub-case is covered in the same test after the Host step and therefore did not execute; the proto-reflection path it targets (`requestOrigin`) no longer feeds the bound head at all. |
| `green/ac4-opengraph-metadata.green.log` | **AC-4 / TC-5 GREEN — 1 passed** against the absolute literal (og:url, rel=canonical, og:image origin, twitter set, 1200x630 PNG fetch re-rooted to the serving base). |
| `green/tc6-unfurl-head.green.log` | **TC-6 GREEN — 5 passed** (head literal assertions re-pointed; strength unchanged: equalities remain equalities). |
| `green/tc7-og-card-variants.green.log` | **TC-7 GREEN — 5 passed** (card fetches at the serving base; og:image asserted as the absolute-host string). |
| `green/tc8-opengraph-image-route.green.log` | **TC-8 — 5 passed**, 1 failed: the documented fail-closed outage test, which by its own header requires the origin STOPPED and throws a named remedy while it is healthy. |
| `green/tc8-origin-outage.green.log` | **TC-8 outage case GREEN — 1 passed** with the origin stopped (per the spec's documented protocol). TC-8 fully green across the two runs. |
| `green/ac3-absent-binding.green.log` | **AC-3 GREEN — 1 passed.** Binding absent → `rel=canonical` degrades to the serving request `http://127.0.0.1:8798/d/share-e2e-figures`, exactly 1 canonical element, never the literal, never relative. |
| `green/surface-check.json` | TC-9: governed surface checker `surface_ok: true`, exit 0. |
| `green/coldboot-check.json` | TC-9: coldboot checker `coldboot_ok: true`, exit 0. |

Other gates: `pnpm typecheck` exit 0 (worktree); `pnpm lint` exit 0 (repo biome, warnings pre-existing);
lockstep unit tests `public-share-mcp-tools{,-rn-parity}` 7/7 passed (origin string + RN twin untouched).

## Blockers (out-of-scope files, named precisely)

1. `packages/web/proxy.ts` — the `/d/<token>` cache-fill subrequest is built
   from `fetch(request.url)` (proxy.ts, "2. Fill") and the cache key from
   `new Request(\`${url.origin}/__public-cache${url.pathname}\`)`
   (`cacheKeyRequest`). `request.url`'s host is derived from the request's
   `Host` header on workerd, so a spoofed `Host` (a) makes the fill fetch a
   REMOTE address → `internal error … remote: true` → 502, and (b) fragments
   the cache key by attacker host. Fix in that file (pin the fill + cache key
   to the serving origin, or loop back through a service binding declared in
   `packages/web/wrangler.jsonc`): AC-2's spoofed-Host case then turns green.
2. `packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts` — fetches the head's
   og:image ABSOLUTELY (`fetchCardPng(request, plainOgImageUrl)` twice). Under
   the bound harness it now targets `https://docs.holocrnlib.com/...` from a
   local run and fails; it needs the same serving-base re-rooting the four
   in-scope specs got. (The task's sprint-04 discharge gate greps only the
   four in-scope files; this file is in the same directory and affected.)
3. `packages/web/e2e/j-cold-forward.spec.ts` — same head-derived absolute
   og:image fetch; quarantined from the managed suite (READ06-003 owns its
   revival) and will need the same re-rooting then.
