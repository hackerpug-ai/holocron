================================================================================
TASK: LWB-001 - Name the writer on the Library row and in the document header
================================================================================

TASK_TYPE:  FEATURE
PRIORITY:   P1
POINTS:     5
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

> Proposed By: nextjs-planner
> Sprint: oc-library-names-writer
> Effort: 1 (One optional display value passes through named files from the archive's answer to two screens and writes no data; the traps (production's archive sends no writer, the header is shared with the public page, its height limit, the tests that read source text) are all named here and show up against local services, but it spans several files and changes shared components.)
> Covers: UC-CLIENT-02/AC-1, UC-CLIENT-02/AC-3

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

The signed-in operator reads who wrote each document on its Library row and in its header, in the archive's own words, while the public page and an archive that reports no writers look as they do today.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never require a writer. The production Library reads the home machine, which sends none, and a web release can ship before that changes: a missing writer must not fail a page, a row or a document.
- Never show a writer on the public share page or its preview card. ProvenanceHeader is shared with that page, so only the signed-in document screen passes it a writer.
- Never work out, guess or reword a writer. Show the archive's `writer` text exactly as it came.
- Never write `writer not recorded (before the split)` in cockpit product code. Those words come from the archive; a missing writer means the archive did not report one and shows nothing.
- Never deploy, or write to a deployed archive or the home machine, in this task.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] Every Library list row from an archive that reports writers shows that document's writer, on the first page and after Show more.
- [ ] The document header shows the same writer as the row, and still does after another client edits the document.
- [ ] A document with no recorded writer reads `writer not recorded (before the split)` on its row and in its header, before and after another client edits it, in full at phone and desktop widths.
- [ ] Search-result rows show no writer text.
- [ ] The public share page and its preview card are unchanged and show no writer.
- [ ] With an archive that reports no writers, /library and /library/<documentId> open as they do today, with no writer text.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: The archive's get_document already answers `writer`, and the cockpit drops it. LNW-001 adds `writer` to every list_documents row. The cockpit's row and record types, LibraryRow and ProvenanceHeader have no writer. The home machine, which production reads, sends none.

Gap: The operator cannot see in the cockpit which client wrote a document.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: Each Library row names its writer [PRIMARY]
  GIVEN: A signed-in operator, and a local archive with more than 50 documents saved through the door by the clients `fulcrum` and `laptop`, some of them shared
  WHEN:  The operator opens /library, presses Show more until it is gone, then opens /library?share=shared
  THEN:  Every row shows the name of the client that saved that document, `fulcrum` or `laptop`, equal to the `writer` list_documents answers for it; rows with no date show it too

AC-2: The document header names the same writer
  GIVEN: The same archive, and a document that `laptop` saved
  WHEN:  The operator opens the document from its row; `fulcrum` then edits its title and content through the door; the operator reloads the document and the Library
  THEN:  The header and the row both name `laptop` before and after the edit, and the edited title and content are shown

AC-3: A pre-split document says so and keeps saying so
  GIVEN: The same archive with one document that has no recorded writer
  WHEN:  The operator reads its row and header at 390 and 1280 pixels wide, `laptop` edits the document through the door, and the operator reads both again
  THEN:  Both places read exactly `writer not recorded (before the split)` before and after the edit; the words are whole and readable, overlap nothing and cause no sideways scrolling

AC-4: Search results claim no writer
  GIVEN: Search answers, whose rows carry no writer
  WHEN:  The operator searches the Library and opens a result
  THEN:  No result row shows a writer name or the pre-split words; the opened document's header names its writer

AC-5: The public page stays free of the writer
  GIVEN: A shared document
  WHEN:  A visitor with no session opens /d/<token> and its preview image
  THEN:  Neither shows a writer, a label for one or an empty space for one, and the public page's header is the same as before this change

AC-6: An archive that reports no writers still works
  GIVEN: The home machine's own code serving its seeded documents, with no `writer` in any answer
  WHEN:  The operator opens /library, filters it, presses Show more where offered, and opens a document
  THEN:  All pages open as they do today, with no failure screen, no writer text and no pre-split words


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/web/server/device/mcp.ts (MODIFY)
- packages/web/components/library/LibraryData.tsx (MODIFY)
- packages/web/components/screens/LibraryScreen.tsx (MODIFY)
- packages/web/components/screens/LibraryScreen.stories.tsx (MODIFY)
- packages/web/components/organisms/LibraryRow.tsx (MODIFY)
- packages/web/components/organisms/LibraryRow.stories.tsx (MODIFY)
- packages/web/components/molecules/ProvenanceHeader.tsx (MODIFY)
- packages/web/components/molecules/ProvenanceHeader.stories.tsx (MODIFY)
- packages/web/components/screens/DocumentScreen.tsx (MODIFY)
- packages/web/components/screens/DocumentScreen.stories.tsx (MODIFY)
- packages/web/app/(app)/library/[documentId]/page.tsx (MODIFY)
- packages/web/e2e/oc-library-names-writer/** (NEW)

writeProhibited:
- packages/web/app/(public)/** — The public page does not change.
- packages/web/components/screens/PublicReaderScreen.tsx — The public screen must not pass a writer.
- packages/web/lib/public-reader/** — The public reader's data carries no writer.
- packages/web/components/og/** — The preview card does not change.
- packages/archive/** — LNW-001 owns the archive side. Import its test harness; do not edit it.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Test the built cockpit, signed in through its real sign-in, against the real local archive Worker and database. Local tests need no Cloudflare access.
- Insert exactly one document with no recorded writer into the test's own local database, and make every other document through the door. State the owner's exception (q-libw-surface-policy-insert) beside that insert.
- Add story states for a row and a header with a client name, with the pre-split words and with no writer.
- Use the existing theme classes and components; add no colour, spacing or font literal.

Ask First:
- Any change to what the public page or its preview card shows.
- Any file outside write_allowed.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/web/server/device/mcp.ts (MODIFY): An optional writer on list rows and on the document record. LWB-002 builds on the list row.
- packages/web/components/organisms/LibraryRow.tsx (MODIFY): The writer on a row, when one is given.
- packages/web/components/molecules/ProvenanceHeader.tsx (MODIFY): The writer in the header, when one is given; the same markup as today when none is.
- packages/web/components/screens/DocumentScreen.tsx (MODIFY): Passes the writer to the header for the signed-in document page only.
- packages/web/e2e/oc-library-names-writer/** (NEW): Tests for this outcome's cockpit, and the local archive and cockpit start-up that LWB-002 reuses.

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/web/server/device/mcp.ts [PRIMARY PATTERN]
   - Lines: 39-130, 260-357, 440-512
   - Focus: The row and record types, and the mappers that refuse a missing field. The writer is the first field allowed to be missing.
2. packages/web/components/organisms/LibraryRow.tsx
   - Lines: 52-168
   - Focus: The row forms and the line that appears only when there is a snippet or a date.
3. packages/web/components/molecules/ProvenanceHeader.tsx
   - Focus: The header shared with the public page, and its height limit of 64 pixels on a phone and 88 on a desktop.
4. packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs
   - Lines: 440-505, 640-800
   - Focus: Serving the built cockpit locally with its own settings, and signing the operator in.
5. packages/archive/tests/sprint-01/door-list.test.ts
   - Focus: Starting a local archive, issuing keys and saving documents through the door.

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- The writer filter, its address and what a search does to it (LWB-002).
- The archive's own answers (LNW-001) and the key-issue refusal (LNW-002).
- A writer on search-result rows or on the public page.
- The asleep and degraded device states, and the failed search for a document with no category (oc-cockpit-home-off).
- The check against the preview archive. The outcome's own check does it after the owner widens the Cloudflare token.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- A missing writer opens every page as before and shows nothing; the pre-split words appear in no cockpit product file.
- The writer is passed through unchanged from the archive's answer to the screen.
- No public-page file changed, and the shared header's markup without a writer is identical to before.
- The pre-split words are fully visible in the row and the header at phone width.
- The tests use the built cockpit, real sign-in and the real local archive, with exactly one directly inserted document.

Should check:
- Rows loaded by Show more and rows with no date show the writer.
- A null, empty or non-text writer is refused as an unreadable answer, and only a missing one is accepted.
- The three existing tests that read these files' source text still hold.
- ChatsScreen rows are unchanged.
- The handoff names any existing web test that could not run on this machine, and does not report it as passed.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Use test-first development with real dependencies. Report one test_summary with summary, changed_files, tests (command, result, output) and risks. Obtain independent review of the exact commit. Product verification follows landing.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** LNW-001 (The writer field on every list_documents row, which the Library row shows and the local tests read)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "exclusive_resources": [
    "port:8791"
  ],
  "guardrails": {
    "write_allowed": [
      "packages/web/server/device/mcp.ts (MODIFY)",
      "packages/web/components/library/LibraryData.tsx (MODIFY)",
      "packages/web/components/screens/LibraryScreen.tsx (MODIFY)",
      "packages/web/components/screens/LibraryScreen.stories.tsx (MODIFY)",
      "packages/web/components/organisms/LibraryRow.tsx (MODIFY)",
      "packages/web/components/organisms/LibraryRow.stories.tsx (MODIFY)",
      "packages/web/components/molecules/ProvenanceHeader.tsx (MODIFY)",
      "packages/web/components/molecules/ProvenanceHeader.stories.tsx (MODIFY)",
      "packages/web/components/screens/DocumentScreen.tsx (MODIFY)",
      "packages/web/components/screens/DocumentScreen.stories.tsx (MODIFY)",
      "packages/web/app/(app)/library/[documentId]/page.tsx (MODIFY)",
      "packages/web/e2e/oc-library-names-writer/** (NEW)"
    ],
    "write_prohibited": [
      "packages/web/app/(public)/** (The public page does not change.)",
      "packages/web/components/screens/PublicReaderScreen.tsx (The public screen must not pass a writer.)",
      "packages/web/lib/public-reader/** (The public reader's data carries no writer.)",
      "packages/web/components/og/** (The preview card does not change.)",
      "packages/archive/** (LNW-001 owns the archive side. Import its test harness; do not edit it.)"
    ]
  },
  "requirements": [
    {
      "description": "Every row of the Library list shows the `writer` that list_documents answers for that document, unchanged, on every page of the list and in every row form the Library uses, whether or not the row has a date. The writer is text a screen reader can reach, and it is not a link or a button.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "The signed-in document page shows, in the document header, the `writer` that get_document answers, unchanged. The row and the header agree for the same document, and both still name the creating client after another client edits it.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "For a document with no recorded writer, the row and the header show the archive's words `writer not recorded (before the split)` exactly, before and after another client edits it. The words are fully visible at phone and desktop widths, without clipping, overlap or sideways scrolling.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "Search-result rows show no writer and never the pre-split words, because search answers carry no writer. Opening a result shows the writer in the document header.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    },
    {
      "description": "The public share page `/d/<token>` and its preview card show no writer and do not change. The shared header renders exactly as before when it is given no writer, and no public-page code passes it one.",
      "id": "AC-5",
      "type": "acceptance_criterion"
    },
    {
      "description": "A row, list or document answer with no `writer` is a valid answer that means the archive did not report one: the Library and document pages open as they do today, with no writer text and never the pre-split words. A `writer` that is present but is not a non-empty string is refused as an unreadable answer, like any other malformed field.",
      "id": "AC-6",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/web/server/device/mcp.ts",
    "packages/web/components/library/LibraryData.tsx",
    "packages/web/components/screens/LibraryScreen.tsx",
    "packages/web/components/screens/LibraryScreen.stories.tsx",
    "packages/web/components/organisms/LibraryRow.tsx",
    "packages/web/components/organisms/LibraryRow.stories.tsx",
    "packages/web/components/molecules/ProvenanceHeader.tsx",
    "packages/web/components/molecules/ProvenanceHeader.stories.tsx",
    "packages/web/components/screens/DocumentScreen.tsx",
    "packages/web/components/screens/DocumentScreen.stories.tsx",
    "packages/web/app/(app)/library/[documentId]/page.tsx"
  ],
  "task_id": "LWB-001",
  "task_type": "FEATURE",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->

## Handoff

```json
{
  "commit_sha": "76bfa11bb0bb0950f7bc9e093fedaf167fd6db72",
  "task": "LWB-001",
  "test_summary": {
    "changed_files": [
      "packages/web/app/(app)/library/[documentId]/page.tsx",
      "packages/web/components/library/LibraryData.tsx",
      "packages/web/components/molecules/ProvenanceHeader.stories.tsx",
      "packages/web/components/molecules/ProvenanceHeader.tsx",
      "packages/web/components/organisms/LibraryRow.stories.tsx",
      "packages/web/components/organisms/LibraryRow.tsx",
      "packages/web/components/screens/DocumentScreen.tsx",
      "packages/web/components/screens/LibraryScreen.tsx",
      "packages/web/e2e/oc-library-names-writer/answer-cases.mjs",
      "packages/web/e2e/oc-library-names-writer/home-stack.mjs",
      "packages/web/e2e/oc-library-names-writer/local-stack.mjs",
      "packages/web/e2e/oc-library-names-writer/writer.test.mjs",
      "packages/web/server/device/mcp.ts"
    ],
    "risks": [
      "Local Workers AI and the embedding fleet on port 4545 were unavailable. AC-4 used the approved recorded hybrid_search answer, then opened a real local archive document. The BFF-001 selection excluded BFF-101/search-pin. Preview verification remains with the sprint driver.",
      "cd packages/web && bun test e2e/sprint-12/mcp-012-share-hops.test.mjs exited 1 on both ae982ba86 and 76bfa11bb. Both had 5 passes and one AC-5 BAD_GATEWAY from fetchDocumentSearch. AC-3's source guard passed.",
      "pnpm tsc --noEmit exited 2 before and after. The logs were byte-identical, with only the known archive TS2345 errors at promotion-gate.e2e.test.ts lines 785 and 786.",
      "Before implementation, node --import tsx --test e2e/oc-library-names-writer/writer.test.mjs exited 1 three times. The initial three writer cases failed. The expanded run also exposed test setup issues with MCP headers and the home filter. After fixing those, five writer cases failed as expected and both compatibility cases passed.",
      "Local node --import tsx --input-type=module startup probes exited 1 twice when pnpm consumed the bindings flag and once for missing Chromium libraries. Direct Wrangler startup and temporary Linux libraries resolved these. PostgreSQL 18 ran from the pinned pgvector image via BFF_001_PG18_BIN.",
      "The sprint specialist hook blocked agent discovery and nextjs-reviewer dispatch. Independent review of this SHA remains with the driver. Mounted check and handoff tools and the standup skill were unavailable. No merge or deployment was performed.",
      "All test services stopped and the worktree is clean. Automatic approval blocked removal of /tmp/lwb-pg-2qAKKtsT because the Critical-File Guard protects the tracked secrets.ts in the temporary source exports. Those exports and the test binaries remain there."
    ],
    "summary": "LWB-001 shows the archive’s writer verbatim on signed-in Library rows and document headers. Missing fields stay absent, malformed values fail closed, and search rows and public shares remain unchanged. Added six story states and reusable local archive and cockpit startup for LWB-002.",
    "tests": [
      {
        "command": "pnpm -C packages/web run build:worker",
        "output": "Vinext Worker build completed, exit 0.",
        "result": "pass"
      },
      {
        "command": "cd packages/web; node --import tsx --test e2e/oc-library-names-writer/writer.test.mjs",
        "output": "9 passed, 0 failed, 0 skipped. All six acceptance criteria covered, including 53 paged rows, 4 shared rows, edits, 390 and 1280 px layouts, 19 home records, malformed writers and the baseline PNG.",
        "result": "pass"
      },
      {
        "command": "cd packages/web && bun test e2e/sprint-11/bff-011-documents-byid.test.mjs",
        "output": "7 passed, 0 failed, 209 assertions.",
        "result": "pass"
      },
      {
        "command": "cd packages/web && bun test e2e/contracts/origin-contract.test.mjs -t 'BFF-001/'",
        "output": "15 passed, 0 failed, 1 filtered out. The list and document contracts matched.",
        "result": "pass"
      },
      {
        "command": "cd packages/web && bun test e2e/sprint-11/lib11-003-document-states.test.mjs",
        "output": "5 passed, 0 failed.",
        "result": "pass"
      },
      {
        "command": "cd packages/web && bun test e2e/sprint-12/mcp-012-share-hops.test.mjs -t 'BFF12-001 AC-3'",
        "output": "1 passed, 5 filtered out in an isolated export of HEAD. The full run is reported under risks.",
        "result": "pass"
      },
      {
        "command": "cd packages/web && bun test e2e/sprint-11/mcp-011-device-hop.test.mjs",
        "output": "6 passed, 0 failed in an isolated export of HEAD.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web run sandbox:capture",
        "output": "Storybook build completed successfully.",
        "result": "pass"
      },
      {
        "command": "cd packages/web && node --import tsx --input-type=module",
        "output": "The inline Chromium check verified all 6 writer stories against the local Storybook build.",
        "result": "pass"
      },
      {
        "command": "cd packages/web && E2E_SHARE_GATED=1 pnpm exec playwright test e2e/sprint-12/design12-001-share-control.spec.ts e2e/sprint-12/design12-002-row-share-surface.spec.ts --project=chromium --workers=1 --reporter=line --grep 'DESIGN12-001 AC-5|DESIGN12-002 AC-3'",
        "output": "2 passed on the private cockpit and Storybook, including Chats and the signed-in header.",
        "result": "pass"
      },
      {
        "command": "pnpm typecheck && pnpm -C packages/web typecheck",
        "output": "Root and web tsgo exited 0.",
        "result": "pass"
      },
      {
        "command": "pnpm fallow:boundaries && pnpm -C packages/web fallow:boundaries",
        "output": "Both reported no issues.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web verify:public-tree",
        "output": "Public-tree guard passed.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web lint",
        "output": "Exit 0 across 382 files, 21 warnings and 2 informational diagnostics.",
        "result": "pass"
      },
      {
        "command": "git diff --name-only -z --relative=packages/web ae982ba86 HEAD | (cd packages/web && xargs -0 pnpm exec biome check)",
        "output": "Checked 13 changed files with no diagnostics.",
        "result": "pass"
      },
      {
        "command": "git diff --check ae982ba86 HEAD",
        "output": "Exit 0.",
        "result": "pass"
      }
    ]
  }
}
```
