================================================================================
TASK: LWB-002 - Filter the Library by writer, and drop that filter for a search
================================================================================

TASK_TYPE:  FEATURE
PRIORITY:   P1
POINTS:     5
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

> Proposed By: nextjs-planner
> Sprint: oc-library-names-writer
> Effort: 2 (The filter's state passes from the address through the server's first load, the browser's matching query and every further page, and it must be settled before the first list call because one kind of archive refuses it; a wrong early step shows up later as a failure screen or a full list that looks filtered.)
> Covers: UC-CLIENT-02/AC-2

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

The operator can narrow the Library to exactly the documents one client wrote, by picking a writer or opening a link, and is never shown an unfiltered result as if it were filtered.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never show documents that were not filtered by writer as if they were: not in a search, not on an archive that reports no writers, and not for a blank writer in the address.
- Never send a writer filter with a search, or to an archive that reports no writers. Both refuse unknown filters, and the refusal shows the operator a failure screen.
- Never filter, count or page by writer in the cockpit. The archive does it.
- Never build the list of writers in the cockpit from rows or from a fixed list. Offer the archive's own `facets.writer`.
- Never deploy, or write to a deployed archive or the home machine, in this task.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] Picking `fulcrum`, or opening /library?writer=fulcrum, lists exactly the documents `fulcrum` wrote, with the right count, through the last Show more.
- [ ] The writer filter combines with category, research type, status and share state, and clears alone or with the others.
- [ ] The writers offered are the archive's own list, whatever filters are set.
- [ ] Starting a search removes the writer from the address and the screen, and the search is sent without it.
- [ ] With an archive that reports no writers, /library?writer=fulcrum shows the normal full list with no writer filter and no sign of one.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: The Library's address carries q, category, type, status and share. List and search share one strict filter schema and one facet parser, and both forward filters unchanged. A writer in the address is ignored today. LNW-001 gives list_documents an optional `filters.writer` and `facets.writer`; hybrid_search and the home machine refuse unknown filters.

Gap: The operator cannot narrow the Library to one client's documents. Adding a writer to the shared schema, or sending it to every archive, would break searches and the production Library.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: The writer filter lists exactly one client's documents [PRIMARY]
  GIVEN: A signed-in operator, and a local archive with more than 50 documents saved by `fulcrum` in between documents saved by `laptop`, and one with no recorded writer
  WHEN:  The operator picks `fulcrum` in the Writer filter, presses Show more until it is gone, reloads the page, and opens the same address in a new tab
  THEN:  The address is /library?writer=fulcrum; the list holds every `fulcrum` document once and no other; the total equals the number `fulcrum` wrote on every page; the reload and the new tab show the same filtered list with `fulcrum` selected

AC-2: It combines with the other filters and clears
  GIVEN: The same archive, where some documents of each client share a category, a research type, a status and a share state
  WHEN:  The operator adds each of the other filters to `fulcrum`, then clears only the writer, then sets it again and presses Clear filters
  THEN:  Each combination lists only documents that match every part, with the matching count; clearing the writer keeps the other filters; Clear filters brings back the full list at /library

AC-3: The filter offers the archive's writers
  GIVEN: The same archive
  WHEN:  The operator opens the Writer filter with no filter set, with `laptop` selected and with a category selected, then opens /library?writer=nobody and /library?writer=
  THEN:  The filter offers `fulcrum` and `laptop` each time and never the pre-split words; `nobody` shows no documents, a count of 0, the no-matches message and a way to clear it; the blank writer shows the full list with no filter marked as set

AC-4: A search visibly drops the writer
  GIVEN: The Library filtered by `fulcrum` and one category
  WHEN:  The operator searches for a word, then clears the search; separately he opens an address that has both a search and a writer
  THEN:  The search's address and screen have no writer filter, the category stays, and the archive receives the search with the category and without a writer; clearing the search does not bring the writer back; the address with both is also searched without a writer and shows no writer filter as set

AC-5: An archive that reports no writers shows its normal Library
  GIVEN: The home machine's own code serving its seeded documents
  WHEN:  The operator opens /library?writer=fulcrum, then /library?writer=fulcrum&share=shared, then changes another filter
  THEN:  The first shows the full list and its full count, as /library does, with no failure screen, no Writer filter, no Clear filters link and no filtered-list message; the second shows the shared documents only; the changed address no longer has a writer; the archive is never sent a writer filter


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/web/server/device/mcp.ts (MODIFY)
- packages/web/server/trpc/routers/documents.ts (MODIFY)
- packages/web/app/(app)/library/(list)/page.tsx (MODIFY)
- packages/web/components/library/LibraryData.tsx (MODIFY)
- packages/web/components/screens/LibraryScreen.tsx (MODIFY)
- packages/web/components/screens/LibraryScreen.stories.tsx (MODIFY)
- packages/web/components/molecules/FilterBar.tsx (MODIFY)
- packages/web/components/molecules/FilterBar.stories.tsx (MODIFY)
- packages/web/e2e/oc-library-names-writer/** (MODIFY)

writeProhibited:
- packages/archive/** — LNW-001 owns the archive side. Import its test harness; do not edit it.
- packages/platform/** — The home machine keeps refusing unknown filters; the cockpit adapts to it.
- packages/web/app/(public)/** — The public page has no filter and does not change.
- packages/web/e2e/sprint-10/** — These tests protect the four existing filters on an archive with no writers and should pass unchanged.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Test the built cockpit, signed in through its real sign-in, against the real local archive Worker and database. Local tests need no Cloudflare access.
- Keep the list input for an address with no writer exactly as it is today, so its first load, its query key and its number of archive calls do not change.
- Give the server's first load and the browser's query the same input object, as the page does now.
- Keep the public count on the share filter archive-wide, never narrowed by writer.

Ask First:
- Any change to how the four existing filters or the search behave.
- Any file outside write_allowed.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/web/server/device/mcp.ts (MODIFY): The optional writer list in list answers, and the writer filter for the list call only.
- packages/web/server/trpc/routers/documents.ts (MODIFY): A list input that accepts a writer and a search input that still refuses one.
- packages/web/app/(app)/library/(list)/page.tsx (MODIFY): Reads the writer from the address and decides whether it applies before the first list call.
- packages/web/components/library/LibraryData.tsx (MODIFY): The Writer filter's choices, from the archive's list.
- packages/web/components/screens/LibraryScreen.tsx (MODIFY): The writer in the address and among the active filters, and dropping it for a search.

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/web/app/(app)/library/(list)/page.tsx [PRIMARY PATTERN]
   - Lines: 41-198
   - Focus: How the address becomes filters, the search branch, the list's first load, and the public count call that already runs with every list.
2. packages/web/components/screens/LibraryScreen.tsx
   - Lines: 44-141
   - Focus: FACET_KEYS, the address changes for a search, a filter and Clear filters, and the empty states that depend on which filters are set.
3. packages/web/components/library/LibraryData.tsx
   - Lines: 82-193
   - Focus: Turning the archive's facets into filter choices, and the list query and its pages.
4. packages/web/server/trpc/routers/documents.ts
   - Lines: 56-114
   - Focus: The one strict filter schema that list and search share today.
5. packages/web/server/device/mcp.ts
   - Lines: 55-86, 304-357, 408-435, 608-660
   - Focus: The facet parser that list and search share, and the two calls that forward filters.

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- The writer on rows and in the header (LWB-001).
- Searching within one writer's documents, and a filter for documents with no recorded writer.
- Choosing more than one writer at a time.
- The archive's filter, count, paging and writer list (LNW-001).
- The check against the preview archive. The outcome's own check does it after the owner widens the Cloudflare token.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- The archive's own answers show that every page of a writer-filtered list was filtered by that writer, and the count matches.
- A search never carries a writer, from the screen, from an address with both, or through the cockpit's search input.
- On an archive that reports no writers, no writer filter is sent and nothing on the page suggests one is set.
- The writers offered come only from `facets.writer`, and a missing list is told apart from an empty one.
- An address with no writer makes the same archive calls with the same arguments as before.

Should check:
- The browser's query reuses the server's first load, with no second list call on opening a filtered page beyond today's background check.
- Blank, repeated and unknown writer values behave as described in both the page and the screen.
- Back, forward and reload keep the address and the list in step.
- The sprint-10 and sprint-13 Library tests pass unchanged where they can run, and the handoff names those that could not run on this machine.
- A `facets.writer` that is present but is not a list of text is refused as an unreadable answer.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Use test-first development with real dependencies. Report one test_summary with summary, changed_files, tests (command, result, output) and risks. Obtain independent review of the exact commit. Product verification follows landing.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** LNW-001 (The optional filters.writer and facets.writer on list_documents, which this filter sends and offers), LWB-001 (Its edits to the same cockpit files, the writer on each row, and the local archive and cockpit start-up for tests)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "exclusive_resources": [
    "port:8791"
  ],
  "guardrails": {
    "write_allowed": [
      "packages/web/server/device/mcp.ts (MODIFY)",
      "packages/web/server/trpc/routers/documents.ts (MODIFY)",
      "packages/web/app/(app)/library/(list)/page.tsx (MODIFY)",
      "packages/web/components/library/LibraryData.tsx (MODIFY)",
      "packages/web/components/screens/LibraryScreen.tsx (MODIFY)",
      "packages/web/components/screens/LibraryScreen.stories.tsx (MODIFY)",
      "packages/web/components/molecules/FilterBar.tsx (MODIFY)",
      "packages/web/components/molecules/FilterBar.stories.tsx (MODIFY)",
      "packages/web/e2e/oc-library-names-writer/** (MODIFY)"
    ],
    "write_prohibited": [
      "packages/archive/** (LNW-001 owns the archive side. Import its test harness; do not edit it.)",
      "packages/platform/** (The home machine keeps refusing unknown filters; the cockpit adapts to it.)",
      "packages/web/app/(public)/** (The public page has no filter and does not change.)",
      "packages/web/e2e/sprint-10/** (These tests protect the four existing filters on an archive with no writers and should pass unchanged.)"
    ]
  },
  "requirements": [
    {
      "description": "The Library list takes one writer, from a Writer filter beside category, research type, status and share state, or from the address `/library?writer=<name>`. It passes the name unchanged to the archive as `filters.writer`, and shows the archive's rows, count and further pages for it. The filtered address can be linked and reloaded.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "The writer filter combines with every other Library filter, clears on its own without touching them, and clears with them through Clear filters, which brings the full list back.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "The writers offered are exactly the archive's `facets.writer`, in its order, whatever filters are set. A name the archive does not know shows an empty filtered list that says nothing matched and can be cleared. A blank writer in the address counts as no filter everywhere on the page.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "The writer filter applies to the list only. When the operator starts a search, the writer leaves the address and the screen while the other filters stay, and it does not return when the search is cleared. An address that has both a search and a writer is searched without the writer and shows no writer filter as set. The cockpit's search input accepts no writer.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    },
    {
      "description": "When the archive's list answer has no `facets.writer`, the archive does not support the filter: the Library offers no Writer filter, sends none, and treats a writer in the address as not set, so the page and its count are those of the same address without it, and the next filter change removes it from the address. An archive that does not answer still shows today's unreachable screen, never an unfiltered list. An empty `facets.writer` means the archive supports the filter and has no recorded writers yet.",
      "id": "AC-5",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/web/server/device/mcp.ts",
    "packages/web/server/trpc/routers/documents.ts",
    "packages/web/app/(app)/library/(list)/page.tsx",
    "packages/web/components/library/LibraryData.tsx",
    "packages/web/components/screens/LibraryScreen.tsx",
    "packages/web/components/screens/LibraryScreen.stories.tsx",
    "packages/web/components/molecules/FilterBar.tsx",
    "packages/web/components/molecules/FilterBar.stories.tsx",
    "packages/web/e2e/oc-library-names-writer/**"
  ],
  "task_id": "LWB-002",
  "task_type": "FEATURE",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->

## Handoff

```json
{
  "commit_sha": "84534170694e1459ff5d01bee1d75067f39a2256",
  "task": "LWB-002",
  "test_summary": {
    "changed_files": [
      "packages/web/app/(app)/library/(list)/page.tsx",
      "packages/web/components/library/LibraryData.tsx",
      "packages/web/components/molecules/FilterBar.tsx",
      "packages/web/components/screens/LibraryScreen.tsx",
      "packages/web/e2e/oc-library-names-writer/answer-cases.mjs",
      "packages/web/e2e/oc-library-names-writer/filter.test.mjs",
      "packages/web/e2e/oc-library-names-writer/home-stack.mjs",
      "packages/web/e2e/oc-library-names-writer/local-stack.mjs",
      "packages/web/e2e/oc-library-names-writer/writer.test.mjs",
      "packages/web/server/device/mcp.ts",
      "packages/web/server/trpc/routers/documents.ts"
    ],
    "risks": [
      "The cockpit sent real hybrid_search requests without writer. Tests used a recorded archive answer without owner approval. Real-model search ranking and a live archive search answer in the cockpit remain unproven.",
      "On c92687c8f the reviewer ran the 35 previously skipped tests with stand-in embeddings. Both six-test sprint-10 suites passed. Of 23 browser tests, clear-all-in-one-action.spec.ts passed only with three Share summary assertions relaxed in a temporary copy (F-3). Sprint-10 files and stories remain unchanged.",
      "Review of c92687c8f ran filter.test.mjs eight times. Three passed, three failed on the F-1 count and two lost Wrangler. The reviewer captured 'Error inside ProxyWorker: Network connection lost'. The initial combined suite also lost home cases to a long PostgreSQL socket path.",
      "Before F-2, the node --import tsx --input-type=module early-exit probe exited 1 with 'Missing expected rejection'. The fixed harness reported both controlled exits.",
      "On 27c86ea2f, cd packages/web && node --import tsx --test e2e/oc-library-names-writer/filter.test.mjs passed once, then exited 1 (2 passed, 1 failed). The MCP read after the fixture update reported 'fetch failed' before AC-1. Neither Worker reported an early exit. I made the Wrangler update asynchronous and restarted the six-run sequence on the new commit.",
      "Before implementation, cd packages/web && node --import tsx --test e2e/oc-library-names-writer/filter.test.mjs exited 1 with two failures from a port collision and a retained home writer. After implementation it exited 1 once (6 passed, 2 failed including the parent) because a new tab required an explicit browser context. Both fixture issues were fixed.",
      "Before implementation, cd packages/web && node --import tsx --test --test-name-pattern='^Writer on' e2e/oc-library-names-writer/filter.test.mjs exited 1 three times with six failing subtests per run. Early runs included a request-count assumption, timeout and disconnect. The last confirmed the missing filter and incorrect search and facet behavior.",
      "The earlier shell batch exited 2 before tests started due to a heredoc delimiter. The corrected batch passed. On c92687c8f the unit project had 31 pending platform tests, and origin-contract BFF-101 and sprint-12 share-hops AC-5 were filtered out."
    ],
    "summary": "Library lists use the archive’s writer choices, counts and cursors. Search drops Writer and home ignores unsupported links. Remediation changed only tests. F-1 waits for both recorded public counts and then network idle, preserving exact assertions. F-2 fails on early Worker exit and names the private log. The fixture update now runs asynchronously without retries. Six consecutive runs passed on 845341706. On c92687c8f the unchanged product passed the Worker build, public-tree guard, 811 unit tests, 15 origin checks, 5 share checks and Storybook build.",
    "tests": [
      {
        "command": "cd packages/web && node --import tsx --test e2e/oc-library-names-writer/filter.test.mjs",
        "output": "Run 1 of 6 in 98.68s. 8 passed, 0 failed, 0 skipped.",
        "result": "pass"
      },
      {
        "command": "cd packages/web && node --import tsx --test e2e/oc-library-names-writer/filter.test.mjs",
        "output": "Run 2 of 6 in 128.02s. 8 passed, 0 failed, 0 skipped.",
        "result": "pass"
      },
      {
        "command": "cd packages/web && node --import tsx --test e2e/oc-library-names-writer/filter.test.mjs",
        "output": "Run 3 of 6 in 118.45s. 8 passed, 0 failed, 0 skipped.",
        "result": "pass"
      },
      {
        "command": "cd packages/web && node --import tsx --test e2e/oc-library-names-writer/filter.test.mjs",
        "output": "Run 4 of 6 in 114.34s. 8 passed, 0 failed, 0 skipped.",
        "result": "pass"
      },
      {
        "command": "cd packages/web && node --import tsx --test e2e/oc-library-names-writer/filter.test.mjs",
        "output": "Run 5 of 6 in 95.32s. 8 passed, 0 failed, 0 skipped.",
        "result": "pass"
      },
      {
        "command": "cd packages/web && node --import tsx --test e2e/oc-library-names-writer/filter.test.mjs",
        "output": "Run 6 of 6 in 107.06s. 8 passed, 0 failed, 0 skipped.",
        "result": "pass"
      },
      {
        "command": "cd packages/web && node --import tsx --test e2e/oc-library-names-writer/writer.test.mjs",
        "output": "9 passed, 0 failed, 0 skipped. Header overflow checks passed at 390 and 1280 px.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web run typecheck",
        "output": "Exit 0.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web run lint",
        "output": "Exit 0. 385 files, 21 warnings and 2 informational findings.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/web run fallow:boundaries",
        "output": "Exit 0. No boundary violations.",
        "result": "pass"
      },
      {
        "command": "git diff --name-only -z --relative=packages/web 4f87c99b3 HEAD | (cd packages/web && xargs -0 pnpm exec biome check)",
        "output": "All 11 changed files clean.",
        "result": "pass"
      },
      {
        "command": "git diff --check 4f87c99b3 HEAD",
        "output": "Exit 0. No whitespace errors.",
        "result": "pass"
      },
      {
        "command": "cd packages/web && node --import tsx --input-type=module",
        "output": "Controlled early-exit probe passed for both Workers. Each error named a nonempty mode-0600 log. Probe logs removed.",
        "result": "pass"
      }
    ]
  }
}
```
