================================================================================
TASK: LRD-001 - Open shared links, figures and preview images from the archive on a reader bound to it
================================================================================

TASK_TYPE:  FEATURE
PRIORITY:   P0
POINTS:     5
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

> Proposed By: nextjs-planner
> Sprint: oc-links-open-on-cloud-archive
> Effort: 2 (The rule gives 1 (a few named files, checked locally); rated 2 because the production reader runs the same origin client and proxy, and the proof needs the reader and the archive running together.)
> Covers: UC-MIGR-02/AC-2, UC-MIGR-02/AC-3

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

On a reader with the ARCHIVE binding, /d/<token>, its figures and its preview image come only from the archive, dead links all look the same, and every /d/<token> answer names its origin; a reader without the binding still reads the home device as before.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never ask the home device for anything on /d/ when the ARCHIVE binding is present, whatever the archive answers.
- Never show an archive failure as the withdrawn page, and never show anything that tells a withdrawn link from one that never existed.
- Never change what a reader without the ARCHIVE binding requests, serves or stores; the one addition is x-holocron-origin: device.
- Never give the reader its own D1 or R2 access to the archive; it asks PublicReader through the binding only.
- Never put a share token, an archive error code or an internal address in a header, a failure body or a log line.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] Two live links open their own documents and preview images from the archive with no home-device address configured.
- [ ] Figure bytes match the stored sha256, and a large figure read slowly arrives whole.
- [ ] Withdrawn, cleared, never-minted and malformed links answer the same 404 bytes and cache-control, and no figure is served under them.
- [ ] Each archive failure answers 502 no-store while a working home device receives no request.
- [ ] GET and HEAD on /d/<token> carry one x-holocron-origin header with the right value in every case in AC-5.
- [ ] The existing public-reader tests pass unedited on a reader without the binding.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: The page, the figure route and the preview image all load through lib/public-reader/origin.ts, which only knows the home device: it needs ORIGIN_BASE_URL and the Cloudflare Access pair, and answers unavailable without them. No answer says which side served it.

Gap: A reader bound to the archive has no home-device address, so every well-formed link on it fails with 502, and a check from outside cannot tell an archive-served page from a device-served one.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: A live link opens its own document from the archive [PRIMARY]
  GIVEN: a reader bound to an archive that holds two different documents shared with tokens, one with a figure and one without, and no home-device address configured
  WHEN:  a visitor with no sign-in opens /d/<token> for each, and then each preview image
  THEN:  each page answers 200 with that document's own title, text, category and date, its figure addresses stay under /d/<token>/assets/, and each preview image is a PNG made from that document's own title and first figure, or from the title alone when it has no figure

AC-2: A figure arrives with the stored bytes, streamed
  GIVEN: a live link whose document has a small figure and one of tens of megabytes stored in the archive
  WHEN:  a visitor opens each figure's address, and reads the large one slowly enough that it takes more than 10 seconds
  THEN:  each answers 200 with the stored content type and bytes whose sha256 equals the stored file's, the large one is not cut off, and the reader never holds a whole figure in memory to serve it

AC-3: Withdrawn and never-minted links cannot be told apart
  GIVEN: a reader bound to the archive, and links not opened in the last minute: one private document that kept its token, one whose token was cleared, one token never minted and one malformed token
  WHEN:  a visitor opens each link, and a real figure id under each
  THEN:  every link answers 404 with the calm withdrawn page, the same body bytes and cache-control public, max-age=60, s-maxage=60, none is stored as a document, every figure answers the same empty 404, and the preview image of the first three is the same neutral card with no title

AC-4: An archive failure is shown as a failure and never falls back
  GIVEN: a reader bound to the archive that also has a working home-device address configured, where the same token is live on the device
  WHEN:  the archive answers figure_bytes_missing or archive_unavailable, gives an unusable answer, does not answer within 10 seconds, or cannot be reached
  THEN:  the page, the figure or the preview image that needed that answer is 502 with cache-control no-store, never the withdrawn page and never stored, and the home device receives no request; a preview whose document loads but whose figure does not is drawn without the figure, as today

AC-5: Every document answer names its origin
  GIVEN: one reader bound to the archive and one without the binding
  WHEN:  a visitor sends GET and HEAD to /d/<token> for a live link twice, a withdrawn link, a malformed token and a link whose origin fails
  THEN:  every answer carries exactly one x-holocron-origin header, archive on the bound reader and device on the other, cached and failed answers included, and nothing the visitor sends changes the value

AC-6: A reader without the binding keeps working as it does today
  GIVEN: a reader with no ARCHIVE binding, as production is, before and after this change
  WHEN:  live, withdrawn, never-minted and malformed links, figures and preview images are opened, with the home device up and then down
  THEN:  statuses, bodies, caching, the single authenticated device request per page and all other headers are the same, the only addition is x-holocron-origin: device on /d/<token>, and the existing public-reader tests pass unedited


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/web/lib/public-reader/origin.ts (MODIFY)
- packages/web/lib/env.server.ts (MODIFY)
- packages/web/proxy.ts (MODIFY)
- packages/web/app/(public)/d/[token]/page.tsx (MODIFY)
- packages/web/app/(public)/d/[token]/assets/[id]/route.ts (MODIFY)
- packages/web/app/(public)/d/[token]/opengraph-image/route.ts (MODIFY)
- packages/web/e2e/oc-links-open-on-cloud-archive/archive-reader.test.mjs (NEW)
- packages/web/e2e/oc-links-open-on-cloud-archive/fixtures/ (NEW)

writeProhibited:
- packages/web/wrangler.jsonc — LOC-002 owns the rehearsal environment; no new binding or variable is needed.
- packages/archive/ — LOC-001 owns the archive side; its interface is fixed for three planners.
- packages/platform/ — The home device's answers do not change, and the link list and link check are mastra-planner's.
- packages/web/worker/ — It already makes the withdrawn page's bytes the same for every token and turns a failed render into a 502.
- packages/web/server/device/ — The signed-in library's device requests are not part of the public reader.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Read packages/web/AGENTS.md and the bundled Next.js guide it points to before writing code.
- Read the binding only through the accessor in lib/env.server.ts, once per request, never at module load.
- Keep relative imports in lib/public-reader/origin.ts: scripts/verify-origin-boundary.mjs bundles that file outside the app build.
- Test the built reader against the real archive Worker with real local D1 and R2; mock neither.
- Pass the commit hooks and commit the work.

Ask First:
- Changing the name or values of x-holocron-origin, or any status, body or cache-control on /d/: mastra-planner's link check reads them.
- Needing anything from PublicReader that LOC-001's interface does not give.
- Any command that would contact Cloudflare with write access.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/web/lib/public-reader/origin.ts (MODIFY): The one place that chooses the archive or the home device; the page, the figure route and the preview image already load through it
- packages/web/proxy.ts (MODIFY): The x-holocron-origin header on every /d/<token> answer
- packages/web/lib/env.server.ts (MODIFY): Only if LOC-003's accessor does not return the binding itself
- packages/web/app/(public)/d/[token]/page.tsx (MODIFY): Only comments that would otherwise be wrong, or a change the archive path proves necessary
- packages/web/app/(public)/d/[token]/assets/[id]/route.ts (MODIFY): Same condition
- packages/web/app/(public)/d/[token]/opengraph-image/route.ts (MODIFY): Same condition
- packages/web/e2e/oc-links-open-on-cloud-archive/archive-reader.test.mjs (NEW): Checks the bound reader end to end, and the origin header and unchanged answers on a reader without the binding
- packages/web/e2e/oc-links-open-on-cloud-archive/fixtures/ (NEW): Only if the test needs its own local archive config or seed files

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/web/lib/public-reader/origin.ts [PRIMARY PATTERN]
   - Focus: The two loaders, what each failure becomes, the 10-second limit and the one-request-per-page rule
2. packages/web/proxy.ts
   - Lines: 250-560
   - Focus: Every branch that answers /d/<token>; stampServingVersion marks each one already and is the pattern for the new header
3. packages/web/app/(public)/d/[token]/opengraph-image/route.ts
   - Focus: How the preview image loads the document and first figure, and what it does when either is missing
4. packages/web/scripts/verify-origin-boundary.mjs
   - Focus: How the origin client is run in real workerd and how device requests are counted
5. packages/archive/tests/harness/door-harness.ts
   - Focus: How the archive is started locally on its own state folder with its migrations applied

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- The holo link list and link check (mastra-planner)
- The PublicReader entrypoint, the rehearsal environment and the rule that keeps 404 pages out of the cache (LOC-001, LOC-002, LOC-003)
- Deploying any reader or archive
- x-holocron-origin on figures and preview images: the scope names /d/<token> only
- Changing the 10-second limit or anything else on the home-device path
- Sign-in and the library on the rehearsal reader

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- With the binding present, no code path under /d/ can reach the home device.
- Withdrawn, cleared, never-minted and malformed links answer the same bytes, status and cache-control.
- An archive failure is never a 404, never a 200 page and never stored.
- Figures are streamed and a slow large figure is not cut off.
- Without the binding only the x-holocron-origin header is new, and existing tests are unedited.

Should check:
- The header is on every branch of proxy.ts that answers /d/<token>, for GET and HEAD, exactly once.
- The archive or device choice is made in one place and not repeated in the routes.
- One archive request is made per page render.
- The public pages still ship no new client JavaScript.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Use test-first development with real dependencies. Report one test_summary with summary, changed_files, tests (command, result, output) and risks. Obtain independent review of the exact commit. Product verification follows landing.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** LOC-001 (The PublicReader entrypoint that returns a shared document and streams its figures by token), LOC-002 (The rehearsal build that carries the ARCHIVE binding and no home-device address), LOC-003 (The ARCHIVE accessor in lib/env.server.ts, the no-store rule for 404 pages, and its landed edit of proxy.ts, which this task edits next)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "exclusive_resources": [
    "local holocron_nonprod database (only while the existing device-backed web tests run)"
  ],
  "guardrails": {
    "write_allowed": [
      "packages/web/lib/public-reader/origin.ts (MODIFY)",
      "packages/web/lib/env.server.ts (MODIFY)",
      "packages/web/proxy.ts (MODIFY)",
      "packages/web/app/(public)/d/[token]/page.tsx (MODIFY)",
      "packages/web/app/(public)/d/[token]/assets/[id]/route.ts (MODIFY)",
      "packages/web/app/(public)/d/[token]/opengraph-image/route.ts (MODIFY)",
      "packages/web/e2e/oc-links-open-on-cloud-archive/archive-reader.test.mjs (NEW)",
      "packages/web/e2e/oc-links-open-on-cloud-archive/fixtures/ (NEW)"
    ],
    "write_prohibited": [
      "packages/web/wrangler.jsonc (LOC-002 owns the rehearsal environment; no new binding or variable is needed.)",
      "packages/archive/ (LOC-001 owns the archive side; its interface is fixed for three planners.)",
      "packages/platform/ (The home device's answers do not change, and the link list and link check are mastra-planner's.)",
      "packages/web/worker/ (It already makes the withdrawn page's bytes the same for every token and turns a failed render into a 502.)",
      "packages/web/server/device/ (The signed-in library's device requests are not part of the public reader.)"
    ]
  },
  "requirements": [
    {
      "description": "With the ARCHIVE binding, /d/<token> and its preview image are built from the document the archive's PublicReader returns for that token, at the same addresses and with the same page as today, and need no home-device address or credentials.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "With the ARCHIVE binding, /d/<token>/assets/<id> streams the archive's bytes unchanged with their content type; the 10-second limit covers waiting for the archive to answer, not sending the figure to the visitor.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "With the ARCHIVE binding, withdrawn, cleared, never-minted and malformed tokens get the same 404 withdrawn page with the same bytes and cache-control, none is stored as a document, no figure is served under them, and no title appears in a preview image.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "With the ARCHIVE binding, an archive answer other than a usable 200 or a 404 becomes 502 with no-store, and the reader never asks the home device, even when its address and credentials are configured.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    },
    {
      "description": "Every GET and HEAD answer on /d/<token> carries one x-holocron-origin header, archive or device, decided only by the binding.",
      "id": "AC-5",
      "type": "acceptance_criterion"
    },
    {
      "description": "Without the ARCHIVE binding the reader's device requests, pages, figures, preview images and caching do not change, apart from the added x-holocron-origin: device header on /d/<token>.",
      "id": "AC-6",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/web/lib/public-reader/origin.ts",
    "packages/web/lib/env.server.ts",
    "packages/web/proxy.ts",
    "packages/web/app/(public)/d/[token]/page.tsx",
    "packages/web/app/(public)/d/[token]/assets/[id]/route.ts",
    "packages/web/app/(public)/d/[token]/opengraph-image/route.ts"
  ],
  "task_id": "LRD-001",
  "task_type": "FEATURE",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->

## Handoff

```json
{
  "commit_sha": "34bc7df6aaaf6c250ffa099a20263190f415adba",
  "task": "LRD-001",
  "test_summary": {
    "changed_files": [
      "packages/web/app/(public)/d/[token]/assets/[id]/route.ts",
      "packages/web/app/(public)/d/[token]/opengraph-image/route.ts",
      "packages/web/e2e/oc-links-open-on-cloud-archive/archive-reader.test.mjs",
      "packages/web/lib/public-reader/origin.ts",
      "packages/web/proxy.ts"
    ],
    "risks": [
      "F-LRD-001-3 covers responses generated outside the proxy that can omit x-holocron-origin. No worker files changed.",
      "The original seven reader tests failed before implementation. LOC-005 resolved the earlier withdrawal fixture collision. All results listed here are from the new commit.",
      "Root lint used a clean export to exclude ignored coordinator records. The platform contract check printed unrelated ImportMeta.main and graphile-worker diagnostics. Fallow skipped three entry points and matched no reachable files in two web zones.",
      "The first browser wait was cancelled before Playwright started to run outage checks first. WebKit libraries resolved with both bundled library paths. Playwright host validation was disabled for the isolated libraries. Both browsers ran.",
      "All verification was local. Services were stopped and the database container removed. No mounted Ship Commander check was available. Independent review and landing remain with the driver."
    ],
    "summary": "F-LRD-001-1 now applies one 10-second archive deadline to headers and the full document body for pages and previews. F-LRD-001-2 bounds preview figure buffering and draws a text-only card on timeout. Before the fix, the tests in 4fbc3f994 reproduced two 200 responses and a card with the delayed figure after 15 seconds. I checked all five files. Asset error cancellation is covered, visitor streams are released at headers, and the proxy waits on cache and render responses. The device retains its original fetch timeout. F-LRD-001-3 remains a driver follow-up as requested.",
    "tests": [
      {
        "command": "node --test packages/web/e2e/oc-links-open-on-cloud-archive/archive-reader.test.mjs",
        "output": "10 passed, 0 skipped. Both late documents returned 502 no-store and recovered with 200 MISS on unchanged URLs. The late figure produced the same PNG as a text-only card. The slow 24 MiB stream retained its size and SHA-256.",
        "result": "pass"
      },
      {
        "command": "node --test packages/web/e2e/oc-links-open-on-cloud-archive/withdrawn-not-stored.test.mjs",
        "output": "4 passed, 0 skipped. Withdrawals, republication, retry, recovery and device caching passed.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web run build:worker",
        "output": "Exit 0. The default build has SELF and no ARCHIVE binding.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web run verify:server-only",
        "output": "Client import of env.server.ts rejected. Canary removed.",
        "result": "pass"
      },
      {
        "command": "cd packages/web && unset E2E_ARTIFACT_DIR && PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1 E2E_OUTAGE_GATED=0 ../../node_modules/.bin/playwright test e2e/public-reader-page.spec.ts e2e/public-asset-route.spec.ts e2e/public-reader-server-only.spec.ts e2e/sprint-04/ e2e/sprint-05/ e2e/sprint-06/token-path-outcomes.spec.ts --workers=1 --reporter=line",
        "output": "72 passed across Chromium and WebKit.",
        "result": "pass"
      },
      {
        "command": "cd packages/web && unset E2E_ARTIFACT_DIR && PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1 E2E_OUTAGE_GATED=1 ../../node_modules/.bin/playwright test e2e/sprint-04/origin-outage.spec.ts --workers=1 --reporter=line",
        "output": "2 passed with the device stopped and a fresh Worker cache.",
        "result": "pass"
      },
      {
        "command": "node packages/web/scripts/verify-public-cache.mjs --case cache-state-observable",
        "output": "MISS then HIT with identical SHA-256 and 54,292 bytes.",
        "result": "pass"
      },
      {
        "command": "node packages/web/scripts/verify-public-cache.mjs --case document-200",
        "output": "PASS",
        "result": "pass"
      },
      {
        "command": "node packages/web/scripts/verify-public-cache.mjs --case document-404",
        "output": "PASS",
        "result": "pass"
      },
      {
        "command": "node packages/web/scripts/verify-public-cache.mjs --case public-privacy",
        "output": "PASS",
        "result": "pass"
      },
      {
        "command": "node packages/web/scripts/verify-public-cache.mjs --case origin-502-and-public-matcher",
        "output": "PASS",
        "result": "pass"
      },
      {
        "command": "node packages/web/scripts/verify-hostile-public-boundary.mjs --case document-traversal",
        "output": "PASS",
        "result": "pass"
      },
      {
        "command": "node packages/web/scripts/verify-hostile-public-boundary.mjs --case hostile-asset-id",
        "output": "PASS",
        "result": "pass"
      },
      {
        "command": "node packages/web/scripts/verify-hostile-public-boundary.mjs --case cross-token-asset",
        "output": "PASS",
        "result": "pass"
      },
      {
        "command": "node packages/web/scripts/verify-hostile-public-boundary.mjs --case public-response-privacy",
        "output": "PASS",
        "result": "pass"
      },
      {
        "command": "node packages/web/scripts/verify-origin-boundary.mjs --case access-forwarding",
        "output": "PASS",
        "result": "pass"
      },
      {
        "command": "node packages/web/scripts/verify-origin-boundary.mjs --case client-bundle-purity",
        "output": "PASS",
        "result": "pass"
      },
      {
        "command": "node packages/web/scripts/verify-origin-boundary.mjs --case missing-credentials",
        "output": "PASS",
        "result": "pass"
      },
      {
        "command": "node packages/web/scripts/verify-origin-boundary.mjs --case origin-unavailable",
        "output": "PASS",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web exec next typegen",
        "output": "Route types generated.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web exec biome check lib/public-reader/origin.ts proxy.ts 'app/(public)/d/[token]/assets/[id]/route.ts' 'app/(public)/d/[token]/opengraph-image/route.ts' e2e/oc-links-open-on-cloud-archive/archive-reader.test.mjs e2e/oc-links-open-on-cloud-archive/withdrawn-not-stored.test.mjs",
        "output": "6 files checked, no fixes.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web run verify:public-tree",
        "output": "One allowed client file and no loading boundaries.",
        "result": "pass"
      },
      {
        "command": "python3 scripts/check-kb-release-gates.py",
        "output": "Archive, web and monitor release gates match.",
        "result": "pass"
      },
      {
        "command": "pnpm run typecheck",
        "output": "Exit 0.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web run typecheck",
        "output": "Exit 0.",
        "result": "pass"
      },
      {
        "command": "cd packages/platform && bun run typecheck:contract",
        "output": "MCP and tools contract clean, exit 0.",
        "result": "pass"
      },
      {
        "command": "pnpm run lint",
        "output": "Clean export of all 15,566 tracked files. 739 warnings, 219 infos, no errors.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web run lint",
        "output": "387 files checked, 21 warnings, 2 infos, no errors.",
        "result": "pass"
      },
      {
        "command": "pnpm run fallow:boundaries",
        "output": "No issues found.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web run fallow:boundaries",
        "output": "No issues found.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web exec vitest run --maxWorkers=1",
        "output": "37 passed in 4 files.",
        "result": "pass"
      },
      {
        "command": "pnpm run test:unit --maxWorkers=1",
        "output": "819 passed, 31 skipped, 0 failed.",
        "result": "pass"
      },
      {
        "command": "git diff --check dfa139ce8 HEAD",
        "output": "Exit 0.",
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
