# TASK: FIX-EDGE-006-1 — Replace the cache-fill same-zone self-fetch (refused error 1042 on real edge) and stop edge error interstitials entering the public cache

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** cloudflare-workers-implementer · **Type:** INFRA · **Points:** 3 · **Wave:** B′ (blocks EDGE-007)
> **Status:** ✅ Completed
> **Commit:** 31d074403e8d987d16454407844c32799cc8b629
> **Priority:** P0 · **Assignee:** cloudflare-workers-implementer · **Proposed by:** kb-run-sprint driver (from cloudflare-workers-reviewer cycle-1 confirmation on EDGE-006)
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

`packages/web/proxy.ts:170` fills the public cache with `fetch(request.url, …)` — a same-zone self-subrequest that real Cloudflare edge refuses with **error 1042** (`Worker cannot access itself through the zone`). Local `wrangler dev` allows the loop-back, so every local suite passes while the deployed Worker's entire document path dies: the reviewer confirmed live that the preview address answers a real circulating token with a 404 whose body is the edge interstitial `error code: 1042` — stamped with the Worker's own `x-holocron-cache: MISS` + 60s cache headers, and **cached for 60 seconds** by the `status === 200 || status === 404` branch at `proxy.ts:198-215`.

Fix both halves:

1. Make the render subrequest reach this same Worker by a mechanism real edge permits. Known remedies: a **self service binding** (wrangler `services` binding naming this same Worker, called via `env.<BINDING>.fetch(...)` — preserves the inner-render header contract and works pre-cutover, unlike routing through the public hostname) or `global_fetch_strictly_public` (rejected as primary: it depends on the public hostname that still points at the incumbent until the cutover). Choose with evidence; local wrangler dev alone is NOT proof — the proof target is the real preview deploy.
2. Gate the cache fill so an edge error interstitial (or any response not produced by this app's render) can never enter `caches.default`. Sprint-05's CONTRACTS ARE FLOOR, not ceiling: genuine app 404s (withdrawn documents) MUST still cache — `packages/web/e2e/sprint-05/withdrawn-page.spec.ts` and `withdrawn-edge-cache.spec.ts` must keep passing untouched. Distinguishing trait is yours to design and prove (the edge interstitial is `text/plain` with a body like `error code: 1042`; app renders are `text/html` / app JSON) — a content-type or app-stamped-header gate that still admits our real 404s satisfies it.

## Why

Every circulating link 404s-with-1042 the moment `holocron-web` serves real traffic, and the first poisoned response poisons the edge cache for 60s. This is the cutover's hardest blocker: EDGE-007 must not run until this lands and is proven on the real preview address.

## How to verify

- **AC-1 (real-edge proof):** deploy the preview (`pnpm --filter @holocron/web deploy:preview`) with the fix and `curl -sS -D - "https://holocron-web.justin-d51.workers.dev/d/<a real circulating token>"` — the body MUST NOT contain `error code: 1042`; the response carries the Worker's own `x-holocron-cache` header. Given FIX-EDGE-006-2 may not have landed yet, the document hop may still fail-close — that is ACCEPTABLE for this AC if and only if the failure is the app's OWN response (not the edge interstitial), named precisely in the evidence.
- **AC-2 (no poisoned cache):** repeat the AC-1 fetch within the TTL window — an error response must NOT come back as a cache HIT with fresh 60s headers; record both responses.
- **AC-3 (sprint-05 floors hold):** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium` — all passed, files untouched.
- **AC-4 (local contract):** the managed-harness local suites that exercise the public-cache path still pass (the local loop-back will now go through the service binding — prove the inner render still receives `INNER_RENDER_HEADER` and that the cache contract semantics are unchanged where they were green).

## CRITICAL CONSTRAINTS (Never tier)

- MUST NOT weaken any existing cache or identity-boundary behavior that is green today; sprint-05's two cache specs are READ-ONLY floors.
- MUST NOT change `packages/docs-reader/**` (the incumbent stays untouched) and MUST NOT add a `routes` entry to wrangler.jsonc (the hostname belongs to EDGE-007).
- MUST NOT use `global_fetch_strictly_public` as the primary mechanism (it would depend on the public hostname pre-cutover); if you find a third mechanism that is better than the self service binding, prove it on real edge and record the choice as an assumption.
- Local `wrangler dev` passing is necessary but NEVER sufficient — every AC that claims edge behavior names the real `*.workers.dev` preview URL and shows its response headers.

## WRITE-ALLOWED:

- `packages/web/proxy.ts`
- `packages/web/wrangler.jsonc` (add the self service binding / required compatibility flags ONLY; keep `workers_dev: true`, keep NO routes)
- `packages/web/e2e/sprint-06/fix-edge-006-1-self-fetch.test.mjs` (NEW — the real-edge proof; bun test, mirrors the EDGE-006 provisioning test's subprocess pattern)
- `.tmp/FIX-EDGE-006-1/**` (evidence)

**WRITE-PROHIBITED:**

- `packages/web/e2e/sprint-05/**` (floors — run them, never edit them)
- `packages/web/lib/public-reader/**`, `packages/docs-reader/**`, any `routes` key
- Any file not explicitly listed in WRITE-ALLOWED

## SPECIFICATION

**Objective.** The deployed preview Worker's document path is served by the app's own render pipeline on real edge — no Cloudflare 1042 interstitial anywhere in any response, and nothing but the app's own 200/404 renders ever enters the public cache.

**Success state.** AC-1..AC-4 all hold with committed evidence from the real preview deploy; the 1042 string appears nowhere in any response; sprint-05 cache specs untouched and green.
