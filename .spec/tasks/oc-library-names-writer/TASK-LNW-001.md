================================================================================
TASK: LNW-001 - Name the writer on list_documents rows, filter and list by writer, and guard the agent's own name
================================================================================

TASK_TYPE:  FEATURE
PRIORITY:   P1
POINTS:     5
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

> Proposed By: cloudflare-workers-planner
> Sprint: oc-library-names-writer
> Effort: 1 (A read-only, additive change in list.ts and catalog.ts whose traps (bind numbering, strict listed schemas, the three tests that compare the captured shape) are all named here and fail fast against a local Worker; it is not narrow because it also edits three existing tests, and it is shared because the cockpit reads these fields.)
> Covers: UC-CLIENT-02/AC-4

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

The archive door's list_documents names the writer on every row, narrows rows, count and paging by an exact writer name, and lists the writers present, while a terminal agent keeps reading its own key's name on what it saved.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never take a writer from the caller. It comes only from documents.writer_client_id joined to client_keys.name; a writer sent in metadata stays ignored data.
- Never write writer_client_id outside document creation, and add no migration: the column and its index are already in 0001_door_v1.sql.
- Never remove, rename, retype or newly require an existing list_documents field, filter, order, cursor, count or refusal. Every addition is optional for callers.
- Never guess a writer. A document with no recorded writer reads exactly `writer not recorded (before the split)`, reused from WRITER_NOT_RECORDED in documents.ts and not copied.
- Never deploy or write to a deployed archive (production, preview or rehearsal) in this task.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] Every list_documents row carries `writer`, in the same words get_document gives for that document.
- [ ] `filters.writer` returns exactly that client's documents, and totalCount, hasMore and nextCursor describe that filtered set on every page.
- [ ] `facets.writer` holds the sorted names of the clients that wrote at least one document in the archive.
- [ ] tools/list shows only the three writer additions on list_documents, and calls that use none of them get the same answers as before plus the added fields.
- [ ] A client named `laptop` reads `laptop` in the save's answer, in get_document and in list_documents, before and after another client edits the document.
- [ ] A document with no recorded writer still reads `writer not recorded (before the split)` after an edit, and a revoked client's documents still carry its name.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: list_documents answers nine row keys, four strict filters and three facets, with no writer. store_document and get_document already answer `writer`, creation binds writer_client_id from the authenticated client, and no update statement names it. The local door tests cover a save and read by one client and a false writer in metadata. The only test that another client's edit keeps the writer needs cloud services, and no test covers a document with no recorded writer or a revoked client's documents.

Gap: The cockpit cannot show or filter by a writer the list does not answer, and no locally runnable test protects the agent's own name through a later edit.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: Every row names its writer [PRIMARY]
  GIVEN: A local archive with documents saved through the door by clients `fulcrum` and `laptop`, and one document with no recorded writer
  WHEN:  A client with archive:read calls list_documents with no filters
  THEN:  Each row has a non-empty string `writer`: `fulcrum`, `laptop` or `writer not recorded (before the split)`, equal to the `writer` get_document answers for the same document

AC-2: The writer filter governs rows, count and paging
  GIVEN: The same archive, with more `fulcrum` documents than one page holds, saved in between the others
  WHEN:  The client walks list_documents pages with `filters: {writer: 'fulcrum'}`, then combines writer with each existing filter, then sends an unknown name, a different letter case, the pre-split words and an empty string
  THEN:  The walk returns every `fulcrum` document once, newest first, with totalCount equal to that number on every page and a null nextCursor at the end; a combined filter returns only documents that match all parts; the unknown name, the other case and the pre-split words each return zero rows and totalCount 0; the empty string is refused like an empty category

AC-3: The archive lists its writers
  GIVEN: The same archive, which also has a client that has written nothing
  WHEN:  The client calls list_documents without filters, with a writer filter, and with a filter that matches nothing
  THEN:  `facets.writer` is `['fulcrum', 'laptop']` in every answer: sorted, without duplicates, without the client that wrote nothing and without the pre-split words; an archive where no document has a recorded writer answers `[]`

AC-4: Existing callers see additions only
  GIVEN: The pre-split capture in packages/archive/tests/harness/pre-split and an MCP client that listed the tools first
  WHEN:  The client compares the listed list_documents tool with the capture, then makes the calls it could make before this change
  THEN:  The listed schemas differ from the capture only by optional `filters.writer` and optional `facets.writer`; the client accepts every answer against the listed output schema; existing rows keep every captured key and value; an unknown filter key and a malformed cursor are still refused as before; no other tool's listing changes

AC-5: A terminal agent reads its own name on what it saved
  GIVEN: Clients `laptop` and `fulcrum`, each with archive:read and archive:write
  WHEN:  `laptop` saves a document while sending a false writer in metadata and reads it back; `fulcrum` then edits its title and content; `laptop` reads it again
  THEN:  The save's answer, get_document and the list_documents row all name `laptop` before the edit, both reads still name `laptop` after it, and the false writer appears as the writer nowhere

AC-6: The recorded writer survives edits and key revocation
  GIVEN: One document with no recorded writer, and documents written by `fulcrum`
  WHEN:  `laptop` edits the document with no recorded writer; the operator revokes `fulcrum`; `laptop` then reads both kinds of document and filters by `fulcrum`
  THEN:  The edited document still reads `writer not recorded (before the split)` in get_document and list_documents; the revoked client's documents still name `fulcrum`, are still returned by its filter, and `fulcrum` is still in `facets.writer`


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/archive/src/door/tools/list.ts (MODIFY)
- packages/archive/src/door/catalog.ts (MODIFY)
- packages/archive/tests/sprint-01/door-list-writer.test.ts (NEW)
- packages/archive/tests/sprint-01/door-list.test.ts (MODIFY)
- packages/archive/tests/sprint-02/door-surviving-tools.test.ts (MODIFY)
- packages/archive/tests/sprint-02/door-reference-flow.e2e.test.ts (MODIFY)

writeProhibited:
- packages/archive/src/door/tools/documents.ts — It already records and answers the writer correctly. Import WRITER_NOT_RECORDED from it.
- packages/archive/src/door/tools/hybrid.ts — Search carries no writer and keeps refusing a writer filter; its facets are a separate schema.
- packages/archive/migrations/** — No schema change is needed.
- packages/archive/tests/harness/pre-split/** — The capture is the contract the tests compare against and stays byte-identical.
- .spec/e2e-policy/archive-door-surface.json — The owner chose a written exception over changing the policy.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Test against the real local Worker and local D1 through the harness and the real MCP client, with keys issued by the real CLI. Local tests need no Cloudflare access.
- Insert exactly one document with no recorded writer into the test's own local database, and make every other document through the door. State the owner's exception (q-libw-surface-policy-insert) beside that insert.
- Widen the three existing tests only for the writer additions, and keep all their other assertions.
- Report the two cloud-backed test files as not run when Cloudflare refuses access. Never report them as passed.

Ask First:
- Any change to an existing list_documents field, filter or refusal.
- Any file outside write_allowed.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/archive/src/door/tools/list.ts (MODIFY): The row's writer, the writer filter and the writer list.
- packages/archive/src/door/catalog.ts (MODIFY): The listed `facets.writer`, and a description that names the writer filter and list.
- packages/archive/tests/sprint-01/door-list-writer.test.ts (NEW): Cover for the new list behavior and for the agent reading its own name. The existing vitest include and the CI door job already collect tests/sprint-01/door-*, so no config changes.
- packages/archive/tests/sprint-01/door-list.test.ts (MODIFY): Allows only the writer additions in its row-key, input-schema and description comparisons.
- packages/archive/tests/sprint-02/door-surviving-tools.test.ts (MODIFY): Allows only optional filters.writer and facets.writer in its nested comparisons for list_documents.
- packages/archive/tests/sprint-02/door-reference-flow.e2e.test.ts (MODIFY): The same allowance in its own copy of that comparison.

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/archive/src/door/tools/list.ts [PRIMARY PATTERN]
   - Lines: 60-369
   - Focus: The filter fragment shared by page and count, the numbered binds, the facet read and the row mapping.
2. packages/archive/src/door/tools/documents.ts
   - Lines: 61-62, 227-235, 336-390
   - Focus: WRITER_NOT_RECORDED, the left join to client_keys, and the rule for a null or empty name.
3. packages/archive/src/door/catalog.ts
   - Lines: 140-147, 212-222, 314-326
   - Focus: documentFacetsOutputSchema, listDocumentsOutputSchema and the list_documents row.
4. packages/archive/tests/sprint-01/door-list.test.ts
   - Focus: The real-door test pattern, its one-retry rule for a reset connection, and the three comparisons that will fail.
5. packages/archive/tests/sprint-02/door-surviving-tools.test.ts
   - Lines: 92-125, 740-812
   - Focus: ADDED_INPUT_PROPERTIES and ADDED_OUTPUT_PROPERTIES cover top-level names only; nested parents are compared whole.

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- The cockpit: the Library row, document header, filter control and address (nextjs-planner's tasks).
- A writer on hybrid_search, search_fts or search_vector, and a filter for documents with no recorded writer.
- The home machine's list_documents in packages/platform.
- Deploying to preview, issuing keys there and adding its one pre-split row. The outcome's cloud check does these after the owner widens the Cloudflare token.
- The key-issue refusal (LNW-002).

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- One filter rule feeds both the page and the count, and paging under a writer filter neither skips, repeats nor leaks a row.
- The row's writer and get_document's writer agree for every kind of document, and the pre-split words come from the one existing constant.
- The three existing tests gained only the writer allowance; the capture is unchanged and any other nested change still fails.
- filters.writer and facets.writer are optional in the listed schemas, and a client that listed the tools accepts the answers.
- The tests use the real local Worker, D1, CLI and MCP client, with exactly one directly inserted document.

Should check:
- The join cannot duplicate a row, and a writer id with no client row reads as not recorded in both tools.
- The writer list does not add a scan of the documents table (OPS-11, OPS-12, OPS-13).
- A document delivered with research_deliver is named and filtered like a saved one.
- list.ts's header comment and its invalid-argument text match the new filter and facet.
- The handoff names the cloud-backed tests that were not run, and records the owner's exception for the inserted row and for the policy's product-target list.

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
    "port:8791"
  ],
  "guardrails": {
    "write_allowed": [
      "packages/archive/src/door/tools/list.ts (MODIFY)",
      "packages/archive/src/door/catalog.ts (MODIFY)",
      "packages/archive/tests/sprint-01/door-list-writer.test.ts (NEW)",
      "packages/archive/tests/sprint-01/door-list.test.ts (MODIFY)",
      "packages/archive/tests/sprint-02/door-surviving-tools.test.ts (MODIFY)",
      "packages/archive/tests/sprint-02/door-reference-flow.e2e.test.ts (MODIFY)"
    ],
    "write_prohibited": [
      "packages/archive/src/door/tools/documents.ts (It already records and answers the writer correctly. Import WRITER_NOT_RECORDED from it.)",
      "packages/archive/src/door/tools/hybrid.ts (Search carries no writer and keeps refusing a writer filter; its facets are a separate schema.)",
      "packages/archive/migrations/** (No schema change is needed.)",
      "packages/archive/tests/harness/pre-split/** (The capture is the contract the tests compare against and stays byte-identical.)",
      ".spec/e2e-policy/archive-door-surface.json (The owner chose a written exception over changing the policy.)"
    ]
  },
  "requirements": [
    {
      "description": "Every object in list_documents `documents[]` carries the new field `writer`, always a non-empty string: the name of the client key that created the document, or exactly `writer not recorded (before the split)` when none is recorded. It is the same value get_document answers as `writer` for that document. No other row key changes.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "list_documents accepts the new optional input `filters.writer`, a non-empty string matched exactly and case-sensitively against the client key name. It combines with category, researchType, status and isPublic, and governs the rows, `totalCount`, `hasMore` and `nextCursor` alike. A name no document was written under, or the pre-split words, returns zero rows and totalCount 0; an empty string is refused.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "list_documents answers the new field `facets.writer`, a sorted array of distinct strings naming every client, revoked ones included, that wrote at least one document in the whole archive, whatever filters are sent. It never holds the pre-split words or a client that wrote nothing, and is `[]` when no document has a recorded writer.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "The additions are `documents[].writer`, `filters.writer` and `facets.writer` only. `filters.writer` and `facets.writer` are listed as optional, so nothing new is required and a client that listed the tools accepts every answer. The tool's description names the writer filter and writer list. Every existing field, filter, order, cursor, count and refusal keeps its name, type and meaning, and no other tool changes.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    },
    {
      "description": "A terminal agent reads its own client key's name as `writer` in store_document's answer, in get_document and in list_documents for a document it saved, and still reads it after another client edits the document. A writer name sent by the caller never becomes the writer.",
      "id": "AC-5",
      "type": "acceptance_criterion"
    },
    {
      "description": "No edit and no key revocation changes a recorded writer: a document with none keeps reading `writer not recorded (before the split)` after another client edits it, and a revoked client's documents keep its name on rows, in `filters.writer` and in `facets.writer`.",
      "id": "AC-6",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/archive/src/door/tools/list.ts",
    "packages/archive/src/door/catalog.ts",
    "packages/archive/tests/sprint-01/door-list.test.ts",
    "packages/archive/tests/sprint-02/door-surviving-tools.test.ts",
    "packages/archive/tests/sprint-02/door-reference-flow.e2e.test.ts"
  ],
  "task_id": "LNW-001",
  "task_type": "FEATURE",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->

## Handoff

```json
{
  "commit_sha": "0b5c40fe003d0be816902d39c9b28a4346d75768",
  "task": "LNW-001",
  "test_summary": {
    "changed_files": [
      "packages/archive/src/door/catalog.ts",
      "packages/archive/src/door/tools/list.ts",
      "packages/archive/tests/sprint-01/door-list-writer.test.ts",
      "packages/archive/tests/sprint-01/door-list.test.ts",
      "packages/archive/tests/sprint-02/door-reference-flow.e2e.test.ts",
      "packages/archive/tests/sprint-02/door-surviving-tools.test.ts"
    ],
    "risks": [
      "Candidate regression run `pnpm -C packages/archive exec vitest run tests/sprint-01/door-list tests/sprint-01/door-documents tests/sprint-01/door-share tests/sprint-01/door-search tests/sprint-02/door-tool-answers --reporter=dot` exited 1 with 7 passed and 2 failed. door-search.test.ts:335 fails on this candidate because it expects hybrid_search to be absent. The retired-tool request hit UND_ERR_SOCKET. Both tool-answer cases passed in isolation on the candidate.",
      "Clean base 5ea4c4d8c ran `pnpm -C packages/archive exec vitest run tests/sprint-01/door-search.test.ts tests/sprint-02/door-tool-answers.test.ts --reporter=dot` and exited 1 with 2 passed and 1 failed. The identical hybrid_search assertion failed at door-search.test.ts:335. Both tool-answer cases passed.",
      "`pnpm tsc --noEmit` fails on this candidate and clean base 5ea4c4d8c with exit 2 and byte-identical TS2345 URL errors in packages/archive/tests/sprint-06/promotion-gate.e2e.test.ts:785-786. The earlier fixture cwd error was fixed. The project typecheck passed. The failing search and promotion tests are outside the authorized files.",
      "Before implementation, `pnpm -C packages/archive exec vitest run tests/sprint-01/door-list-writer.test.ts` and `pnpm -C packages/archive exec vitest run tests/sprint-01/door-list.test.ts` each exited 1 with one RED test. The pre-split row lacked writer and the schema lacked filters.writer. Both passed on the final candidate.",
      "`node --import tsx --input-type=module` stalled during local D1 measurement and was stopped with exit 137. The measurement completed with `node --import tsx` on 7528baef4 before the test-only fixture correction. OPS-11/12/13. At 4 and 1,004 MCP-created documents, three keys and two writers, the writer facet read 5 rows at both sizes via documents_writer_client_id_idx. Total facet reads rose from baseline 9/2,009 to 14/2,014. Filtered page/count stayed at 10/4 reads for three matches and 1/0 for a missing name. Zero query writes. The two-page MCP walk returned all three matches once.",
      "The filtered page uses a temporary sort for matching documents. Existing archive-wide facets still scale with archive size.",
      "Cloud tests were not run. packages/archive/tests/sprint-02/door-surviving-tools.test.ts uses remote preview bindings and packages/archive/tests/sprint-02/door-reference-flow.e2e.test.ts deploys to preview. No deployed archive was touched.",
      "Mounted check and handoff tools were unavailable. Project checks ran directly. Independent review of this commit remains with the sprint driver."
    ],
    "summary": "LNW-001 adds the creation writer to list_documents rows, an exact optional writer filter shared by paging and count, and a sorted archive-wide writer facet. Local MCP tests cover delivery, spoofed metadata, edits, revocation and the existing missing-writer label. Owner exception q-libw-surface-policy-insert covers one local pre-split insert and the writer proof’s product targets. The policy, captures and migrations are unchanged.",
    "tests": [
      {
        "command": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-list",
        "output": "Final commit, 2 files and 2 tests passed against local Wrangler, D1, CLI-issued keys and the MCP SDK.",
        "result": "pass"
      },
      {
        "command": "cd packages/archive && node --import tsx",
        "output": "Local MCP tools/list comparison with git archive 5ea4c4d8c via stdin. 50 tools compared. 49 unchanged. Only the list_documents description, optional filters.writer and optional facets.writer changed.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts",
        "output": "3 files and 3 tests passed in workerd.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts",
        "output": "Candidate isolation run passed both tests, including all 34 retired names.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run typecheck && corepack pnpm@9.15.4 run fallow:boundaries && corepack pnpm@9.15.4 run lint && pnpm -C packages/archive exec wrangler deploy --dry-run --env=\"\"",
        "output": "Exit 0. No boundary violations. Lint reported 739 warnings and 219 infos. Wrangler 4.127.1 built 231.36 KiB gzip. No deployment.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 exec vitest run --project unit --reporter=json --outputFile=node_modules/.cache/ship-commander/unit.json",
        "output": "811 passed, 31 pending, 0 failed.",
        "result": "pass"
      },
      {
        "command": "git diff --check 5ea4c4d8c HEAD && git diff --quiet 5ea4c4d8c HEAD -- .spec/e2e-policy/archive-door-surface.json packages/archive/tests/harness/pre-split packages/archive/migrations",
        "output": "Exit 0. Six authorized files changed and the worktree is clean.",
        "result": "pass"
      }
    ]
  }
}
```
