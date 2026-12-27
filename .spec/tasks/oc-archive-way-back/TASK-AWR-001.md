================================================================================
TASK: AWR-001 - Show a stranger one plain try-again page when a shared link cannot be read for a moment
================================================================================

TASK_TYPE:  FEATURE
PRIORITY:   P0
POINTS:     3
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

> Proposed By: nextjs-planner
> Sprint: oc-archive-way-back
> Effort: 1 (It puts one constant page on the failure branches of one function and updates three named places that hold the old wording, and a local reader shows the result at once; it is shared because the production reader serves the same page.)
> Covers: UC-MIGR-04/AC-2

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

When the archive cannot answer for a moment, a visitor who opens a shared link sees a short page asking them to try again shortly, never the document, the withdrawn page or a raw error.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never answer a failure with 200 or 404, and never let one be stored.
- Never say or suggest that the link is good, that the document exists or that it was withdrawn: during a failure the reader does not know.
- Never put a token, an error code, an internal address or a device, owner or product name in the page.
- Never change the withdrawn page or a live document's bytes.
- Never contact docs.holocrnlib.com or any deployed Worker from a test.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] Each archive failure in AC-1 shows the try-again page with 502 and no-store on the built reader.
- [ ] A scan of the page's source finds none of the forbidden words, and two links give the same bytes.
- [ ] Following the try-again link after recovery opens the document, with JavaScript on and off.
- [ ] A device-backed reader, a failed render request and a render that answers with something other than a page all give the same page, and HEAD gives no body.
- [ ] Screenshots at phone and desktop width, light and dark, are in the report beside the withdrawn page.
- [ ] The existing public reader tests pass; none loses an assertion.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: Read on main at f7e134d70; try-again-page.ts does not exist, so nothing of this task is built. When the archive fails, the status and caching are already right, 502 and no-store, and archive-reader.test.mjs checks them. The body is not. Visitors get raw text by three ways, all in serveDocument in proxy.ts: the Worker entry's line "Public document render failed: the origin is unavailable.", which the last branch passes on; proxy.ts's own line "Public document render failed." when the render request throws; and, through the same last branch, whatever else a render answered, such as a server error or an edge text like "error code: 1042". error.tsx still says "your holocron is asleep", which names the product and is wrong for an archive.

Gap: The outcome asks for a plain try-again page during a temporary failure. A visitor gets a raw error line.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: The failure is a page a stranger can read [PRIMARY]
  GIVEN: a reader bound to the archive, and a live link with no stored copy
  WHEN:  the archive is unavailable, gives an unusable answer, takes longer than 10 seconds or cannot be reached, and a visitor opens the link
  THEN:  the answer is 502 with cache-control no-store and an HTML page with the wording in context.x-interface; the page holds nothing of the document and not the withdrawn wording

AC-2: The page gives nothing away
  GIVEN: that failure page
  WHEN:  its whole source is read, title included
  THEN:  it names no device, no owner and no product, and holds no share token, error code, internal address or claim that the document exists; it is the same bytes for every link

AC-3: Trying again works
  GIVEN: a visitor on the failure page, with JavaScript on or off
  WHEN:  the archive answers again and the visitor follows the page's try-again link
  THEN:  the same address opens the document, and nothing of the failure was stored

AC-4: Every way the page can fail looks the same
  GIVEN: a reader bound to the archive, and one that still reads the home device
  WHEN:  the origin fails, the reader's own render request fails, or that request answers with something that is not a rendered page, and the link is opened with GET and with HEAD
  THEN:  each GET gets this same page and each HEAD gets no body, with the status context.x-interface gives and never 200 or 404; cache-control and the x-holocron headers are what they are today, and figures and preview images fail as they do today

AC-5: It is readable anywhere and is not the withdrawn page
  GIVEN: a phone-width and a desktop-width screen, in light and in dark
  WHEN:  the failure page and the withdrawn page are opened side by side
  THEN:  the failure page is readable without scrolling sideways, loads no font, script or image, and differs from the withdrawn page in its heading and its text; the withdrawn page is unchanged


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/web/lib/public-reader/try-again-page.ts (NEW)
- packages/web/lib/public-reader/__tests__/try-again-page.test.ts (NEW)
- packages/web/proxy.ts (MODIFY)
- packages/web/app/(public)/d/[token]/error.tsx (MODIFY)
- packages/web/lib/device-status-copy.ts (MODIFY)
- packages/web/e2e/oc-links-open-on-cloud-archive/archive-reader.test.mjs (MODIFY)
- scripts/lib/e2e-web/selftest.mjs (MODIFY)

writeProhibited:
- packages/web/worker/ — The Worker entry already turns a failed render into a 502 with no-store. Its one line of text is only a signal to proxy.ts, which now gives the visitor the page.
- packages/web/lib/public-reader/origin.ts — It already turns every archive failure into one unavailable answer; scripts/verify-origin-boundary.mjs pins its own outage body.
- packages/web/components/molecules/EmptyState.tsx — Shared with the signed-in pages; removing their asleep state belongs to oc-cockpit-home-off.
- packages/web/app/(public)/d/[token]/not-found.tsx — The withdrawn page does not change.
- packages/archive/ — PublicReader already answers failures as it should.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Read packages/web/AGENTS.md and the bundled Next.js guide it points to before writing code.
- Keep the wording and the page in one module with no imports, used by proxy.ts and error.tsx.
- Keep PUBLIC_RENDER_ERROR_MARKER on error.tsx: the Worker finds a failed render by it.
- Test the built reader against the real archive Worker with local D1 and R2.
- Pass the commit hooks and commit the work.

Ask First:
- Changing the wording in context.x-interface.
- Any change to a status, a cache rule or a header on /d/ that context.x-interface does not name.
- Changing any wording in lib/device-status-copy.ts: only its comment is in this task.
- Adding client JavaScript to the public pages.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/web/lib/public-reader/try-again-page.ts (NEW): The wording and the finished page, the one place every failure takes it from
- packages/web/proxy.ts (MODIFY): Both failure branches of serveDocument answer with the page instead of raw text
- packages/web/app/(public)/d/[token]/error.tsx (MODIFY): The same wording, in place of the asleep message, if this boundary ever shows in a browser
- packages/web/lib/device-status-copy.ts (MODIFY): Its comment no longer says the public error page reads this copy
- packages/web/lib/public-reader/__tests__/try-again-page.test.ts (NEW): The page's words, and the scan for what it must not hold
- packages/web/e2e/oc-links-open-on-cloud-archive/archive-reader.test.mjs (MODIFY): The page in each real failure this file already causes, and recovery
- scripts/lib/e2e-web/selftest.mjs (MODIFY): The fail-closed self-check looks for the new page instead of the asleep wording

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/web/proxy.ts [PRIMARY PATTERN]
   - Focus: serveDocument: the catch around the render request, and the last branch, which passes any other body and content type through
2. packages/web/worker/document-response.ts
   - Focus: assertDocumentRenderFidelity: how a failed render already becomes a 502 before proxy.ts sees it
3. packages/web/e2e/oc-links-open-on-cloud-archive/archive-reader.test.mjs
   - Focus: outage(), slowReader() and reader(): every real archive failure is already caused here, and a binding can be pointed at a small stand-in Worker
4. packages/web/app/(public)/d/[token]/not-found.tsx
   - Focus: The withdrawn page this one must differ from
5. .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md
   - Focus: T-ARCH-003 and T-ARCH-004: what the failure page must say and must not name

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- The signed-in pages' asleep wording (oc-cockpit-home-off).
- Failure answers for figures and preview images, which have no page.
- Serving an old copy of a document during a failure.
- Sampling links during the rehearsals (AWR-002).
- Deploying any reader.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- Every failure on /d/<token> gives an error status, no-store and the one page, on both kinds of reader.
- The page's source holds no token, error code, address, or device, owner or product name.
- The page never says the link is good or withdrawn.
- The first open after recovery shows the document.
- The withdrawn page and live documents are unchanged byte for byte.

Should check:
- Both failure branches in proxy.ts use the one module.
- The try-again link works with JavaScript off.
- No client JavaScript was added under app/(public).
- A withdrawn page and a redirect still pass through untouched.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Use test-first development with real dependencies. Report one test_summary with summary, changed_files, tests (command, result, output) and risks. Obtain independent review of the exact commit. Product verification follows landing.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** None

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "exclusive_resources": [
    "packages/web Worker build (one at a time on this machine)",
    "local e2e-web origin port 4111"
  ],
  "guardrails": {
    "write_allowed": [
      "packages/web/lib/public-reader/try-again-page.ts (NEW)",
      "packages/web/lib/public-reader/__tests__/try-again-page.test.ts (NEW)",
      "packages/web/proxy.ts (MODIFY)",
      "packages/web/app/(public)/d/[token]/error.tsx (MODIFY)",
      "packages/web/lib/device-status-copy.ts (MODIFY)",
      "packages/web/e2e/oc-links-open-on-cloud-archive/archive-reader.test.mjs (MODIFY)",
      "scripts/lib/e2e-web/selftest.mjs (MODIFY)"
    ],
    "write_prohibited": [
      "packages/web/worker/ (The Worker entry already turns a failed render into a 502 with no-store. Its one line of text is only a signal to proxy.ts, which now gives the visitor the page.)",
      "packages/web/lib/public-reader/origin.ts (It already turns every archive failure into one unavailable answer; scripts/verify-origin-boundary.mjs pins its own outage body.)",
      "packages/web/components/molecules/EmptyState.tsx (Shared with the signed-in pages; removing their asleep state belongs to oc-cockpit-home-off.)",
      "packages/web/app/(public)/d/[token]/not-found.tsx (The withdrawn page does not change.)",
      "packages/archive/ (PublicReader already answers failures as it should.)"
    ]
  },
  "requirements": [
    {
      "description": "On an archive-backed reader every archive failure on /d/<token> answers 502, no-store, with the one try-again page as text/html.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "The try-again page's source is constant and free of device, owner and product names, tokens, error codes and addresses.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "The page's one action reopens the same address without client JavaScript, and the first open after recovery serves the document.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "Every failure branch on both kinds of reader serves the one page with an error status, and nothing else about the answer changes: a server error keeps its status, and an unusable 200 or 404 becomes 502.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    },
    {
      "description": "The try-again page stands alone, follows the visitor's light or dark setting, and cannot be mistaken for the withdrawn page, which does not change.",
      "id": "AC-5",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/web/proxy.ts",
    "packages/web/app/(public)/d/[token]/error.tsx",
    "packages/web/lib/device-status-copy.ts",
    "packages/web/e2e/oc-links-open-on-cloud-archive/archive-reader.test.mjs",
    "scripts/lib/e2e-web/selftest.mjs"
  ],
  "task_id": "AWR-001",
  "task_type": "FEATURE",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->

## Handoff

```json
{
  "commit_sha": "93c88a06d6b8268ddf00b5ee98f54752ace6948e",
  "task": "AWR-001",
  "test_summary": {
    "changed_files": [
      "packages/web/app/(public)/d/[token]/error.tsx",
      "packages/web/e2e/oc-links-open-on-cloud-archive/archive-reader.test.mjs",
      "packages/web/lib/device-status-copy.ts",
      "packages/web/lib/public-reader/__tests__/try-again-page.test.ts",
      "packages/web/lib/public-reader/try-again-page.ts",
      "packages/web/proxy.ts",
      "scripts/lib/e2e-web/selftest.mjs"
    ],
    "risks": [
      "Existing cached documents may still be served for up to 60 seconds.",
      "Local verification only. The sprint specialist hook blocked agent selection. Independent review of this commit is the driver's next step. No mounted check or handoff tools were available. Nothing was deployed."
    ],
    "summary": "Shared links now return one anonymous, no-store HTML page during temporary failures. Try again reopens the same URL without scripts. Failed requests and unusable 200 or 404 responses become 502. Existing server errors keep their status. Live and withdrawn pages retain their existing behavior. Before the fix, tests exposed raw text, missing retry links and title, and a missing page module. A named Worker entrypoint distinguished a rejected fetch from an HTTP 500. Earlier lint, fixture path, tooling and test import failures were resolved before submission.",
    "tests": [
      {
        "command": "pnpm lint",
        "output": "Clean git archive of the candidate outside .cache. 1873 files, 739 warnings, zero errors.",
        "result": "pass"
      },
      {
        "command": "TMPDIR=\"$(realpath \"$TMPDIR\")\" pnpm test:unit",
        "output": "820 passed, 31 skipped.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web lint",
        "output": "390 files, 21 warnings, zero errors.",
        "result": "pass"
      },
      {
        "command": "git commit",
        "output": "All six hooks passed, including both typechecks, both boundary checks, web lint and verify:public-tree.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web exec vitest run",
        "output": "40 passed, including document-response and full HTML source checks.",
        "result": "pass"
      },
      {
        "command": "node --test packages/web/e2e/oc-links-open-on-cloud-archive/archive-reader.test.mjs",
        "output": "15 passed on local Workers, D1, R2, Hono and PostgreSQL. Identical HTML across links, GET and HEAD on both readers, timeouts, thrown fetch, invalid 200/404, encoded 503, redirects and first retry with JS on and off. Screenshot pairs in .tmp/AWR-001/ include 375-light-temporary.png and 375-light-withdrawn.png, 375-dark-temporary.png and 375-dark-withdrawn.png, 1280-light-temporary.png and 1280-light-withdrawn.png, 1280-dark-temporary.png and 1280-dark-withdrawn.png.",
        "result": "pass"
      },
      {
        "command": "node --test packages/web/e2e/oc-links-open-on-cloud-archive/withdrawn-not-stored.test.mjs",
        "output": "4 passed, including immediate recovery and unchanged withdrawal caching.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web build:worker",
        "output": "Worker build exited 0.",
        "result": "pass"
      },
      {
        "command": "node scripts/lib/e2e-web/selftest.mjs fail-closed --port 18789",
        "output": "No bindings yielded a no-store 502 page and a bodyless 502 asset.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web verify:public-cache --case cache-state-observable",
        "output": "Cache fill and hit returned identical bytes.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web verify:public-cache --case document-200",
        "output": "The live document kept its public 60-second policy.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web verify:public-cache --case document-404",
        "output": "The withdrawn page kept its public 60-second policy.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web verify:public-cache --case public-privacy",
        "output": "Set-Cookie and Vary were absent.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web verify:public-cache --case origin-502-and-public-matcher",
        "output": "Repeated requests returned uncached 502 responses. Separate wire checks confirmed GET 852 bytes and HEAD 0 with origin and version headers.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web verify:origin-boundary --case client-bundle-purity",
        "output": "764 client files, zero binding references.",
        "result": "pass"
      },
      {
        "command": "pnpm --filter @holocron/web exec playwright test e2e/public-reader-server-only.spec.ts --project=chromium",
        "output": "2 passed, five figures loaded without JavaScript.",
        "result": "pass"
      },
      {
        "command": "E2E_OUTAGE_GATED=1 pnpm --filter @holocron/web exec playwright test e2e/sprint-04/origin-outage.spec.ts --project=chromium --grep 'origin outage'",
        "output": "1 passed with the test origin stopped.",
        "result": "pass"
      },
      {
        "command": "STORYBOOK_DISABLE_TELEMETRY=1 pnpm -C packages/web sandbox:capture",
        "output": "Storybook build exited 0.",
        "result": "pass"
      },
      {
        "command": "bun test packages/web/e2e/sprint-08/design08-001-render-contract.test.mjs",
        "output": "14 passed, including unchanged operator wording.",
        "result": "pass"
      }
    ]
  }
}
```
