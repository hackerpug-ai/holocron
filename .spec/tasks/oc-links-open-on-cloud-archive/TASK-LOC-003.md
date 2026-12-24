================================================================================
TASK: LOC-003 - Keep the withdrawn page out of the archive-backed reader's cache
================================================================================

TASK_TYPE:  FEATURE
PRIORITY:   P1
POINTS:     3
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

> Proposed By: cloudflare-workers-planner
> Sprint: oc-links-open-on-cloud-archive
> Effort: 2 (Compounding: a page stored by mistake outlives its request and answers later visitors, in a file the production reader also runs.)
> Covers: UC-MIGR-02/AC-3

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

On a reader bound to the archive, the withdrawn page is never stored, live documents still are, and the production reader's caching is unchanged.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never change what a reader without the ARCHIVE binding stores, stamps or answers.
- Never store a failure or a 404 page on the archive-backed reader.
- Never let an archive-backed reader fall back to the home device.
- Never decide the mode from anything in the request; only the binding decides.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] Repeated requests for a withdrawn link on the archive-backed reader are rendered each time, with no stored entry and no cache header.
- [ ] A document at that address is served at once.
- [ ] Live documents still report a miss and then a hit; failures are no-store.
- [ ] The existing public-cache checks pass unedited for the device-backed reader.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: proxy.ts stores both 200 and 404 pages for 60 seconds and stamps a miss or hit header on both. Production's checks require that.

Gap: The owner's rule for the cloud-served reader is that a withdrawn or never-minted link is never stored as a document entry, and today's code would store it.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: The withdrawn page is never stored [PRIMARY]
  GIVEN: a reader bound to the archive and a token that shows the withdrawn page
  WHEN:  a visitor opens the link twice, and once with HEAD
  THEN:  every answer is 404 with cache-control public, max-age=60, s-maxage=60 and no cache-hit or cache-miss header, each request is rendered again, and no cache entry exists for that link

AC-2: A link that becomes live is not hidden by an earlier 404
  GIVEN: a reader bound to the archive that has just shown the withdrawn page for a link
  WHEN:  the same address next renders a document
  THEN:  the visitor gets the document at once with status 200

AC-3: Live documents are still cached and failures are not
  GIVEN: a reader bound to the archive
  WHEN:  a document renders with 200, and separately a render fails
  THEN:  the document is stored for 60 seconds and reported as a miss and then a hit, and the failure is no-store, not stored and carries no cache header

AC-4: The production reader's caching does not change
  GIVEN: a reader with no archive binding, as production is
  WHEN:  a live link and a withdrawn link are each opened twice
  THEN:  both report a miss and then a hit with today's headers, and the existing cache tests pass unedited


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/web/proxy.ts (MODIFY)
- packages/web/lib/env.server.ts (MODIFY)
- packages/web/e2e/oc-links-open-on-cloud-archive/withdrawn-not-stored.test.mjs (NEW)

writeProhibited:
- packages/web/wrangler.jsonc — LOC-002 owns the environment; no new variable is needed.
- packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts — It fixes the production reader's caching, which must not change.
- packages/web/scripts/verify-public-cache.mjs — Same reason.
- packages/web/app/ — The reader's routes and pages are nextjs-planner's.
- packages/web/worker/ — It already makes the withdrawn page's bytes the same for every token.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Keep PUBLIC_CACHE_CONTROL and PUBLIC_CDN_CACHE_CONTROL as they are in proxy.ts: e2e/sprint-12/bff-012-share-mutations.test.mjs reads them from the file.
- Read the ARCHIVE binding in one place, lib/env.server.ts.
- Test against the built reader in a real local wrangler dev.
- Pass the commit hooks and commit the work.

Ask First:
- Any change to the production reader's cache times or headers.
- Adding the x-holocron-origin header here: it is nextjs-planner's task.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/web/lib/env.server.ts (MODIFY): The one accessor that says whether this reader is bound to the archive
- packages/web/proxy.ts (MODIFY): The rule that keeps 404 pages out of the archive-backed reader's cache
- packages/web/e2e/oc-links-open-on-cloud-archive/withdrawn-not-stored.test.mjs (NEW): Checks both kinds of reader

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/web/proxy.ts [PRIMARY PATTERN]
   - Lines: 225-560
   - Focus: The cache lookup, the store step and the headers
2. packages/web/lib/env.server.ts
   - Focus: How bindings are read
3. packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts
   - Focus: The production behavior that must stay
4. packages/web/scripts/verify-public-cache.mjs
   - Focus: How the cache is observed against a real local Worker
5. packages/web/worker/document-response.ts
   - Focus: How the withdrawn page is made the same for every token

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- Loading documents from the archive (nextjs-planner)
- The x-holocron-origin header (nextjs-planner)
- Caching of figures and preview images
- Clearing a document cached just before its link was withdrawn

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- No 404 page enters the cache on the archive-backed reader, by this code or by the framework's cache.
- The device-backed reader behaves exactly as before and its tests are unedited.
- The mode comes only from the binding.
- Failures are never stored.

Should check:
- HEAD and GET agree.
- The binding is read in one place.
- Live documents are still cached on the archive-backed reader.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Use test-first development with real dependencies. Report one test_summary with summary, changed_files, tests (command, result, output) and risks. Obtain independent review of the exact commit. Product verification follows landing.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** LOC-002 (The rehearsal build that carries the ARCHIVE binding, which is the only archive-backed reader this rule can run on)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "guardrails": {
    "write_allowed": [
      "packages/web/proxy.ts (MODIFY)",
      "packages/web/lib/env.server.ts (MODIFY)",
      "packages/web/e2e/oc-links-open-on-cloud-archive/withdrawn-not-stored.test.mjs (NEW)"
    ],
    "write_prohibited": [
      "packages/web/wrangler.jsonc (LOC-002 owns the environment; no new variable is needed.)",
      "packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts (It fixes the production reader's caching, which must not change.)",
      "packages/web/scripts/verify-public-cache.mjs (Same reason.)",
      "packages/web/app/ (The reader's routes and pages are nextjs-planner's.)",
      "packages/web/worker/ (It already makes the withdrawn page's bytes the same for every token.)"
    ]
  },
  "requirements": [
    {
      "description": "On the archive-backed reader a 404 page is never put in the shared cache, carries neither x-holocron-cache nor cf-cache-status, tells Cloudflare's own cache not to store it, and keeps cache-control public, max-age=60, s-maxage=60.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "An earlier withdrawn answer never delays or replaces a document at the same address.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "On the archive-backed reader, 200 documents are cached for 60 seconds with the same miss and hit headers as today, and failures stay no-store and unstored.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "Without the ARCHIVE binding the reader caches 200 and 404 pages exactly as it does today.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/web/proxy.ts",
    "packages/web/lib/env.server.ts"
  ],
  "task_id": "LOC-003",
  "task_type": "FEATURE",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->

## Handoff

```json
{
  "commit_sha": "517c3a0796ae3cd74b87e00fa3f4675510d27426",
  "task": "LOC-003",
  "test_summary": {
    "changed_files": [
      "packages/web/e2e/oc-links-open-on-cloud-archive/withdrawn-not-stored.test.mjs",
      "packages/web/lib/env.server.ts",
      "packages/web/proxy.ts"
    ],
    "risks": [
      "OPS-02 and OPS-17. Each withdrawn archive visit required one render and one lookup with no hit claim. Traffic under abuse is unmeasured. The existing 60-second window for a previously cached live document remains.",
      "The test used the real local PublicReader over loopback for SELF renders until LRD-001 wires the archive route and origin header. No remote account access, deployment or live verification occurred.",
      "The first device outage probe timed out before Worker readiness. Waiting for a real withdrawn response resolved it. A temporary copy selected another pnpm and Chromium lacked shared libraries. Restored locked dependencies, loaded temporary libraries and reran the unchanged specs with workspace Playwright.",
      "The passing platform contract gate printed two out-of-scope diagnostics for ImportMeta.main in fleet-router.ts and graphile-worker in queue/backend.ts.",
      "The Cloudflare operating-budgets and release-health guides were missing locally. The sprint leaf hook blocked MCP resource listing. Mounted Ship Commander check was unavailable. Independent review and operational approval remain with the driver."
    ],
    "summary": "LOC-003 added getArchiveBinding() and a per-request cache policy. Archive 404s retain public, max-age=60, s-maxage=60, send Cloudflare-CDN-Cache-Control no-store and skip both cache stamps and storage. The proxy ignores non-200 archive hits. Device caching is unchanged. Before implementation AC-1 saw CDN max-age=60 and AC-2 returned a stale 404 after publication. Both passed after the fix.",
    "tests": [
      {
        "command": "corepack pnpm@9.15.4 install --offline --frozen-lockfile --ignore-scripts --reporter=append-only",
        "output": "Exit 0. Restored the workspace lockfile versions, including web ai 7.0.84. Active commit hooks passed.",
        "result": "pass"
      },
      {
        "command": "node --test packages/web/e2e/oc-links-open-on-cloud-archive/withdrawn-not-stored.test.mjs",
        "output": "4 passed, 0 failed. Archive GET, GET and HEAD made 3 PublicReader reads. Both cache keys stayed empty. Publishing the same row produced 200 MISS. Live 200s and device 404s hit after one read. Two uncached 502s recovered after D1 repair.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web run build:worker",
        "output": "Vinext completed the default Worker build. It warned about chunk size and route classification.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web exec wrangler deploy --dry-run --config dist/server/wrangler.json",
        "output": "Wrangler exited in dry-run mode. Bundle measured 5629.09 KiB gzipped.",
        "result": "pass"
      },
      {
        "command": "bun packages/platform/src/cli/holo.ts seed:e2e --reset --json",
        "output": "Exit 0 against a private loopback pgvector container.",
        "result": "pass"
      },
      {
        "command": "node packages/web/scripts/verify-public-cache.mjs --case origin-502-and-public-matcher",
        "output": "PASS. Two requests during an outage, no-store, no cache stamp or redirect.",
        "result": "pass"
      },
      {
        "command": "node packages/web/scripts/verify-public-cache.mjs --case cache-state-observable",
        "output": "PASS. 200 MISS then HIT. Both returned 54264 identical bytes.",
        "result": "pass"
      },
      {
        "command": "node packages/web/scripts/verify-public-cache.mjs --case document-200",
        "output": "PASS. HTTP 200 with the public 60-second cache headers.",
        "result": "pass"
      },
      {
        "command": "node packages/web/scripts/verify-public-cache.mjs --case document-404",
        "output": "PASS. HTTP 404 MISS with the public 60-second cache headers.",
        "result": "pass"
      },
      {
        "command": "node packages/web/scripts/verify-public-cache.mjs --case public-privacy",
        "output": "PASS. No Set-Cookie or Vary.",
        "result": "pass"
      },
      {
        "command": "../../node_modules/.bin/playwright test e2e/sprint-05/withdrawn-edge-cache.spec.ts --workers=1",
        "output": "8 passed in Chromium and WebKit projects. The recorded warm window had 21 hits in 21 visits and zero origin fills.",
        "result": "pass"
      },
      {
        "command": "../../node_modules/.bin/playwright test e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --workers=1",
        "output": "1 passed. Verified the withdrawn page through the browser. Stopped the Worker, Hono origin and private database.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web exec vitest run --maxWorkers=1",
        "output": "37 tests passed in 4 files.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web run e2e:target-negative",
        "output": "Static server rejected with harness exit 2. Control passed.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web run e2e:origin-negative",
        "output": "Stopped origin rejected with harness exit 3. Control passed.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web run verify:public-tree",
        "output": "Passed. Six files scanned and only the allowed error boundary was a client file.",
        "result": "pass"
      },
      {
        "command": "python3 scripts/check-kb-release-gates.py",
        "output": "Archive, web and monitor reference gates matched their release jobs.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web exec next typegen",
        "output": "Route types generated successfully.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web exec biome check proxy.ts lib/env.server.ts e2e/oc-links-open-on-cloud-archive/withdrawn-not-stored.test.mjs",
        "output": "Three files checked with no fixes or diagnostics.",
        "result": "pass"
      },
      {
        "command": "pnpm run lint",
        "output": "Exit 0. 739 warnings and 219 informational diagnostics.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web run lint",
        "output": "Exit 0. 21 warnings and 2 informational diagnostics.",
        "result": "pass"
      },
      {
        "command": "cd packages/platform && bun run typecheck:contract",
        "output": "Exit 0. MCP and tools contract surface clean. Two diagnostics outside the contract.",
        "result": "pass"
      },
      {
        "command": "pnpm typecheck",
        "output": "Exit 0 in both commit hooks.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web run typecheck",
        "output": "Exit 0 in the implementation commit hook.",
        "result": "pass"
      },
      {
        "command": "pnpm fallow:boundaries",
        "output": "No boundary violations in the implementation commit hook.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web run fallow:boundaries",
        "output": "No boundary violations in the implementation commit hook.",
        "result": "pass"
      },
      {
        "command": "pnpm run test:unit --maxWorkers=1",
        "output": "811 passed, 31 skipped and 0 failed across 118 files.",
        "result": "pass"
      },
      {
        "command": "git diff --check 5af9298fa HEAD",
        "output": "Exit 0. Only the three authorized paths changed.",
        "result": "pass"
      },
      {
        "command": "git status --short",
        "output": "Clean worktree.",
        "result": "pass"
      }
    ]
  }
}
```
