================================================================================
TASK: AWR-001 - Show a stranger one plain try-again page when a shared link cannot be read for a moment
================================================================================

TASK_TYPE:  FEATURE
PRIORITY:   P0
POINTS:     3
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

> Proposed By: nextjs-planner
> Sprint: oc-archive-way-back-2
> Effort: 1 (It replaces the answer in three named failure branches of two files with one constant page and leaves the document, withdrawn and cache paths alone, and a local reader shows the result at once; it is shared because the production reader serves the same page.)
> Covers: UC-MIGR-04/AC-2

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

When a shared link cannot be read for a moment, its visitor sees a short page asking them to try again shortly, never the document, the withdrawn page or a raw error.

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
- [ ] Following the try-again link after recovery opens the document, with JavaScript off and on.
- [ ] The device-backed reader and each kind of failed render request in AC-4 give the same page, and HEAD gives no body.
- [ ] Screenshots at phone and desktop width, light and dark, are in the report beside the withdrawn page.
- [ ] The existing public reader tests pass; none loses an assertion.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: Read in the code on main at 07341b10f; packages/web is the same there as at 7cfe98d5c. When the archive fails, the status and caching are already right, 502 and no-store, and archive-reader.test.mjs checks them. The body is not. (1) worker/document-response.ts replaces the failed render with the plain-text line "Public document render failed: the origin is unavailable." (2) proxy.ts answers "Public document render failed." when its render request throws. (3) The last branch of proxy.ts passes any other failed answer through as it came: a 5xx body, or Cloudflare's plain-text "error code: 1042" with its own 200 or 404. error.tsx still says "your holocron is asleep", which names the product and is wrong for an archive.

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
  THEN:  it names no device, no owner and no product, and holds no share token, error code, internal address or claim that the document exists; it is the same bytes for every link that fails

AC-3: Trying again works
  GIVEN: a visitor on the failure page, with JavaScript on or off
  WHEN:  the archive answers again and the visitor follows the page's try-again link
  THEN:  the same address opens the document, and nothing of the failure was stored

AC-4: Every way the page can fail looks the same
  GIVEN: a reader bound to the archive, and one that still reads the home device
  WHEN:  the origin fails, or the reader's own render request fails, answers with a 5xx status, or answers 200 or 404 with something that is not a page, and the link is opened with GET and with HEAD
  THEN:  each GET gets this same page with 502 and no-store, and each HEAD gets the same status and headers with no body; x-holocron headers are what they are today, no cache-state header appears, and figures and preview images fail as they do today

AC-5: It is readable anywhere and is not the withdrawn page
  GIVEN: a phone-width and a desktop-width screen, in light and in dark
  WHEN:  the failure page and the withdrawn page are opened side by side
  THEN:  the failure page is readable without scrolling sideways, its source asks for no font, script, stylesheet or image, and it differs from the withdrawn page in its heading and its text; the withdrawn page is unchanged


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/web/lib/public-reader/try-again-page.ts (NEW)
- packages/web/worker/document-response.ts (MODIFY)
- packages/web/proxy.ts (MODIFY)
- packages/web/app/(public)/d/[token]/error.tsx (MODIFY)
- packages/web/lib/device-status-copy.ts (MODIFY)
- packages/web/worker/document-response.test.ts (MODIFY)
- packages/web/e2e/oc-links-open-on-cloud-archive/archive-reader.test.mjs (MODIFY)

writeProhibited:
- packages/web/lib/public-reader/origin.ts — It already turns every archive failure into one unavailable answer, and scripts/verify-origin-boundary.mjs checks the text of its own outage body.
- packages/web/components/molecules/EmptyState.tsx — Shared with the signed-in pages; removing their asleep state belongs to oc-cockpit-home-off.
- packages/web/app/(public)/d/[token]/not-found.tsx — The withdrawn page does not change.
- packages/archive/ — PublicReader already answers failures as it should.
- packages/platform/ — The link watch and the rehearsals are AWR-002 and the AWB tasks.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Read packages/web/AGENTS.md and the bundled Next.js guide it points to before writing code.
- Keep the wording and the page in one module with no imports, used by the Worker entry, proxy.ts and error.tsx.
- Keep PUBLIC_RENDER_ERROR_MARKER on error.tsx: the Worker finds a failed render by it.
- Test the built reader against the real archive Worker with local D1 and R2.
- Pass the commit hooks and commit the work.

Ask First:
- Changing the wording in context.x-interface.
- Any change to a status, a cache rule or a header on /d/ that AC-4 does not name.
- Adding client JavaScript to the public pages.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/web/lib/public-reader/try-again-page.ts (NEW): The wording and the finished page, the one place every failure branch takes it from
- packages/web/worker/document-response.ts (MODIFY): A failed render answers with the page instead of one line of plain text
- packages/web/proxy.ts (MODIFY): A render request that fails, answers 5xx or answers with something that is not a page gets the same page
- packages/web/app/(public)/d/[token]/error.tsx (MODIFY): The same wording, in place of the asleep message, if this boundary ever shows in a browser
- packages/web/lib/device-status-copy.ts (MODIFY): Header comment only: it no longer says the public error page reads this wording
- packages/web/worker/document-response.test.ts (MODIFY): The page's body, content type and status
- packages/web/e2e/oc-links-open-on-cloud-archive/archive-reader.test.mjs (MODIFY): The page in each real failure this file already causes, in a failed render request, and after recovery

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/web/worker/document-response.ts [PRIMARY PATTERN]
   - Focus: assertDocumentRenderFidelity: where a failed render becomes the 502 with a plain-text line
2. packages/web/proxy.ts
   - Focus: serveDocument: the catch around the render request, isAppRenderContentType, and the last branch, which passes a failed answer's status, type and body through
3. packages/web/e2e/oc-links-open-on-cloud-archive/archive-reader.test.mjs
   - Focus: outage(), slowReader() and reader(): every real archive failure is already caused here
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
- Opening links on a steady beat during the rehearsals (AWR-002, planned by mastra-planner).
- Deploying any reader.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- Every failure on /d/<token> gives 502, no-store and the one page, on both kinds of reader.
- The page's source holds no token, error code, address, or device, owner or product name.
- The page never says the link is good or withdrawn.
- The first open after recovery shows the document.
- The withdrawn page and live documents are unchanged byte for byte.

Should check:
- All three failure branches use the one module.
- The try-again link works with JavaScript off.
- No client JavaScript was added under app/(public).
- Redirects and 4xx answers other than 404 pass through proxy.ts as before.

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
      "packages/web/worker/document-response.ts (MODIFY)",
      "packages/web/proxy.ts (MODIFY)",
      "packages/web/app/(public)/d/[token]/error.tsx (MODIFY)",
      "packages/web/lib/device-status-copy.ts (MODIFY)",
      "packages/web/worker/document-response.test.ts (MODIFY)",
      "packages/web/e2e/oc-links-open-on-cloud-archive/archive-reader.test.mjs (MODIFY)"
    ],
    "write_prohibited": [
      "packages/web/lib/public-reader/origin.ts (It already turns every archive failure into one unavailable answer, and scripts/verify-origin-boundary.mjs checks the text of its own outage body.)",
      "packages/web/components/molecules/EmptyState.tsx (Shared with the signed-in pages; removing their asleep state belongs to oc-cockpit-home-off.)",
      "packages/web/app/(public)/d/[token]/not-found.tsx (The withdrawn page does not change.)",
      "packages/archive/ (PublicReader already answers failures as it should.)",
      "packages/platform/ (The link watch and the rehearsals are AWR-002 and the AWB tasks.)"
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
      "description": "Every failure branch on both kinds of reader answers 502, no-store, with the one page; other headers, and the answers for documents, withdrawals, redirects, figures and preview images, do not change.",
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
    "packages/web/worker/document-response.ts",
    "packages/web/proxy.ts",
    "packages/web/app/(public)/d/[token]/error.tsx",
    "packages/web/lib/device-status-copy.ts",
    "packages/web/worker/document-response.test.ts",
    "packages/web/e2e/oc-links-open-on-cloud-archive/archive-reader.test.mjs"
  ],
  "task_id": "AWR-001",
  "task_type": "FEATURE",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->
