================================================================================
TASK: AWD-001 - Pause every write on the old system with the same moving message while reads keep answering
================================================================================

TASK_TYPE:  FEATURE
PRIORITY:   P0
POINTS:     8
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

> Proposed By: mcp-planner
> Sprint: oc-archive-way-back
> Effort: 3 (Blast radius: it puts triggers on the old system's documents and files, so a mistake either blocks every save there or lets a change through while the way back reconciles.)
> Covers: UC-MIGR-04/AC-2

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

While the old system is paused, every door and background writer that would change its documents, links or files is told the archive is moving and nothing was saved, every read answers as usual, and only the way back's own reconcile can write.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never refuse a read because of the pause, or because the pause state cannot be read.
- Never report a save, share or publish as done when the pause stopped it, and never leave half of one stored.
- Never reuse or change HOLO_MIGRATION_READ_ONLY, its code, its wording or its 423 body.
- Never let a database that was not prepared, or that lost the control table in a snapshot, start refusing writes.
- Never change or remove an existing row when preparing a database.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] Every manifest tool with a side effect is refused with the exact message at /mcp and over stdio, and stores nothing.
- [ ] Read tools and read routes answer the same paused and not paused.
- [ ] Every non-GET /api route answers 423 with the same code and message, and a write already under way in the background is stopped by the database.
- [ ] A write that loses the race stores nothing, title and text together, and none commits after the pause call returns.
- [ ] Pause and resume act on one database with no restart.
- [ ] An unreadable state refuses writes only; an unprepared database behaves as today.
- [ ] A snapshot-shaped database can be written before preparing, prepared twice and paused.
- [ ] The reconcile entry writes during the pause and nothing else does.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: The old system can refuse writes only through HOLO_MIGRATION_READ_ONLY, a setting for the whole process from the earlier Convex move, with its own wording. It is checked at the start of a tool call, on non-GET /api routes, and in jobs and missions. publish-report.ts does not check it, so a research run already going can still save a document. update_document writes the title and the text in two separate statements.

Gap: The way back needs the old system still while the archive's changes are reconciled into it: one switch per database, the same sentence the archive door gives, and no write that slips in behind it.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: Every agent write gets the moving message [PRIMARY]
  GIVEN: a paused old system and a valid agent key
  WHEN:  each tool the compatibility manifest marks with a side effect is called at /mcp, and one of them through the stdio server
  THEN:  each is refused with code ARCHIVE_READ_ONLY and the exact message in context.x-interface, and no row, file or job is created

AC-2: Reads never pause
  GIVEN: a paused old system with documents, a figure, a live link and a withdrawn link
  WHEN:  every tool with no side effect that needs no outside service is called, the tools are listed, and the public article, its figure, the document routes and health are read
  THEN:  all answer as they do when it is not paused, and the withdrawn link still answers not found

AC-3: Every other entrance is closed too
  GIVEN: a paused old system
  WHEN:  each non-GET /api route is called with a key that may use it, and a research run, a mission, a queued job or a holo command that was already going tries to save a document or a file
  THEN:  each route answers 423 with the same code and message, the background write is stopped by the database, and a research run stopped this way keeps its report and does not claim a published document

AC-4: A write caught halfway tells the truth
  GIVEN: a save, a title-and-text update, an import, a share or a withdrawal admitted just before the pause
  WHEN:  the pause lands before it commits
  THEN:  the caller gets the moving message and nothing of the change is stored; and once the pause call has returned, no earlier write can still commit

AC-5: The pause is a switch for one database
  GIVEN: a running server and a second old-system database on the same Postgres
  WHEN:  the first database is paused and later resumed
  THEN:  the next write on the first is refused and, after resuming, saves, with no restart; the second is never affected

AC-6: An unknown state is not a pause and not a pass
  GIVEN: a pause state that cannot be read, and separately a database that was never prepared
  WHEN:  a write and a read are tried on each
  THEN:  with the unreadable state the write is refused with the unknown-state message and the read still answers; the database that was never prepared works as it does today, and pausing it is refused by name

AC-7: A restored snapshot can be prepared
  GIVEN: a database holding only the eight content tables a snapshot keeps, restored from an old system that already had this change
  WHEN:  a document is written before preparing, the database is prepared twice, then paused
  THEN:  the first write saves, preparing changes no content row and repeats safely, and the pause then holds as on the full system

AC-8: Only the reconcile writes through the pause
  GIVEN: a paused old system
  WHEN:  the reconcile entry writes a document and a file row in its transaction while another connection tries the same
  THEN:  the reconcile's rows are stored, the other is refused, and the exception ends with that transaction


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/way-back/old-system-pause.ts (NEW)
- packages/platform/src/db/migrations/0053_way_back_control.sql (NEW)
- packages/platform/src/mcp/executor.ts (MODIFY)
- packages/platform/src/mcp/gateway.ts (MODIFY)
- packages/platform/src/http/hono-app.ts (MODIFY)
- packages/platform/src/research/publish-report.ts (MODIFY)
- packages/platform/src/research/workflow/commit.ts (MODIFY)
- packages/platform/src/mission/document-publish.ts (MODIFY)
- packages/platform/src/migrate/inventory.ts (MODIFY)
- packages/platform/tests/integration/way-back/old-system/** (NEW)
- packages/platform/tests/integration/db/share-token-uniqueness.test.ts (MODIFY)
- packages/platform/src/http/middleware/__tests__/scoped-key.test.ts (MODIFY)

writeProhibited:
- packages/platform/src/cutover/ — The older read-only fence and its wording are pinned by many tests and scripts; import its tool classification, change nothing.
- packages/platform/src/cli/ — AWJ-003 edits holo.ts; the commands for this pause come in AWD-002.
- packages/archive/ — The archive's own door is AWJ-001 and AWJ-002.
- packages/platform/src/hive/migrations/ — The hive holds no documents and is not paused.
- packages/mcp/ — The stdio server passes the door's answer on; it needs no pause of its own.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Take the code and messages word for word from context.x-interface; the archive door says the same sentence.
- Decide which tools write from the manifest's side_effects, as the older fence does, never from a list of names.
- Test against a real server and real Postgres in databases the test creates and drops.
- Pass the commit hooks and commit the work.

Ask First:
- Changing a word of the message or the code.
- Fencing tables other than documents, document_assets and file_objects.
- Letting any write other than the reconcile through the pause.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/platform/src/way-back/old-system-pause.ts (NEW): Prepare, pause, resume, read the state, the refusal, and the reconcile entry the migration runner imports
- packages/platform/src/db/migrations/0053_way_back_control.sql (NEW): The control row, the revoked-key table AWD-002 uses, and the database fence
- packages/platform/src/mcp/executor.ts (MODIFY): Checks the pause before a writing tool and saves a title-and-text update as one change
- packages/platform/src/mcp/gateway.ts (MODIFY): Answers a paused write with the plain message, without the code repeated in it
- packages/platform/src/http/hono-app.ts (MODIFY): Refuses non-GET /api calls, and answers a document route stopped midway
- packages/platform/src/research/publish-report.ts (MODIFY): Reports a publish the pause stopped as not published
- packages/platform/src/research/workflow/commit.ts (MODIFY): Only if the run needs it to keep its report and say why it was not published
- packages/platform/src/mission/document-publish.ts (MODIFY): Only if a stopped mission publish would otherwise claim success
- packages/platform/src/migrate/inventory.ts (MODIFY): Names the two new tables among the old system's own records
- packages/platform/tests/integration/way-back/old-system/** (NEW): Pause, race, resume, reads, snapshot shape and reconcile on real services
- packages/platform/tests/integration/db/share-token-uniqueness.test.ts (MODIFY): Stops assuming 0052 is the last migration
- packages/platform/src/http/middleware/__tests__/scoped-key.test.ts (MODIFY): Keeps its one write case meaningful when no database is reachable

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/platform/src/cutover/soak-fence.ts [PRIMARY PATTERN]
   - Lines: 280-334
   - Focus: How the older fence picks writing tools and /api methods; follow its shape, not its wording
2. packages/platform/src/mcp/executor.ts
   - Lines: 418-440, 1820-2000
   - Focus: Where a tool is admitted, and the save, update, share and withdraw statements
3. packages/platform/src/http/hono-app.ts
   - Lines: 296-300, 570-625, 1112-1170
   - Focus: Middleware order and the three document write routes, which turn any database error into 422
4. packages/platform/src/db/migrations/0048_documents_updated_at.sql
   - Focus: House style for a hand-written migration that adds a trigger to documents
5. packages/platform/src/migrate/snapshot.ts
   - Lines: 1-75, 1413-1450
   - Focus: A snapshot keeps every function and the content tables' triggers but drops every other table

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- Commands that prepare, pause and resume the old system, and refusing revoked keys (AWD-002).
- The archive door's pause and the revoke command (AWJ-002, AWJ-003).
- Reconciling, and deciding which side serves (the migration runner).
- Stopping derived writes such as passages, embeddings and telemetry.
- Removing the older read-only fence, and deploying to the old system.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- Writing tools come from the manifest and every non-GET /api route is covered.
- No read path depends on the pause state.
- A missing control table never blocks a write, and an unreadable one never lets a write through.
- No write admitted earlier commits after the pause returns, and none is reported as saved.
- The older fence's code, wording and tests are unchanged.

Should check:
- The messages match context.x-interface word for word, at /mcp, over stdio and on /api.
- The reconcile exception cannot outlive its transaction on a pooled connection.
- 0053 runs alone on an eight-table database and twice on a full one.
- Tests touch only databases they made.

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
  "guardrails": {
    "write_allowed": [
      "packages/platform/src/way-back/old-system-pause.ts (NEW)",
      "packages/platform/src/db/migrations/0053_way_back_control.sql (NEW)",
      "packages/platform/src/mcp/executor.ts (MODIFY)",
      "packages/platform/src/mcp/gateway.ts (MODIFY)",
      "packages/platform/src/http/hono-app.ts (MODIFY)",
      "packages/platform/src/research/publish-report.ts (MODIFY)",
      "packages/platform/src/research/workflow/commit.ts (MODIFY)",
      "packages/platform/src/mission/document-publish.ts (MODIFY)",
      "packages/platform/src/migrate/inventory.ts (MODIFY)",
      "packages/platform/tests/integration/way-back/old-system/** (NEW)",
      "packages/platform/tests/integration/db/share-token-uniqueness.test.ts (MODIFY)",
      "packages/platform/src/http/middleware/__tests__/scoped-key.test.ts (MODIFY)"
    ],
    "write_prohibited": [
      "packages/platform/src/cutover/ (The older read-only fence and its wording are pinned by many tests and scripts; import its tool classification, change nothing.)",
      "packages/platform/src/cli/ (AWJ-003 edits holo.ts; the commands for this pause come in AWD-002.)",
      "packages/archive/ (The archive's own door is AWJ-001 and AWJ-002.)",
      "packages/platform/src/hive/migrations/ (The hive holds no documents and is not paused.)",
      "packages/mcp/ (The stdio server passes the door's answer on; it needs no pause of its own.)"
    ]
  },
  "requirements": [
    {
      "description": "Every agent write gets the moving message: given a paused old system and a valid agent key, when each tool the compatibility manifest marks with a side effect is called at /mcp, and one of them through the stdio server, then each is refused with code ARCHIVE_READ_ONLY and the exact message in context.x-interface, and no row, file or job is created.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "Reads never pause: given a paused old system with documents, a figure, a live link and a withdrawn link, when every tool with no side effect that needs no outside service is called, the tools are listed, and the public article, its figure, the document routes and health are read, then all answer as they do when it is not paused, and the withdrawn link still answers not found.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "Every other entrance is closed too: given a paused old system, when each non-GET /api route is called with a key that may use it, and a research run, a mission, a queued job or a holo command that was already going tries to save a document or a file, then each route answers 423 with the same code and message, the background write is stopped by the database, and a research run stopped this way keeps its report and does not claim a published document.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "A write caught halfway tells the truth: given a save, a title-and-text update, an import, a share or a withdrawal admitted just before the pause, when the pause lands before it commits, then the caller gets the moving message and nothing of the change is stored; and once the pause call has returned, no earlier write can still commit.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    },
    {
      "description": "The pause is a switch for one database: given a running server and a second old-system database on the same Postgres, when the first database is paused and later resumed, then the next write on the first is refused and, after resuming, saves, with no restart; the second is never affected.",
      "id": "AC-5",
      "type": "acceptance_criterion"
    },
    {
      "description": "An unknown state is not a pause and not a pass: given a pause state that cannot be read, and separately a database that was never prepared, when a write and a read are tried on each, then with the unreadable state the write is refused with the unknown-state message and the read still answers; the database that was never prepared works as it does today, and pausing it is refused by name.",
      "id": "AC-6",
      "type": "acceptance_criterion"
    },
    {
      "description": "A restored snapshot can be prepared: given a database holding only the eight content tables a snapshot keeps, restored from an old system that already had this change, when a document is written before preparing, the database is prepared twice, then paused, then the first write saves, preparing changes no content row and repeats safely, and the pause then holds as on the full system.",
      "id": "AC-7",
      "type": "acceptance_criterion"
    },
    {
      "description": "Only the reconcile writes through the pause: given a paused old system, when the reconcile entry writes a document and a file row in its transaction while another connection tries the same, then the reconcile's rows are stored, the other is refused, and the exception ends with that transaction.",
      "id": "AC-8",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/platform/src/mcp/executor.ts",
    "packages/platform/src/mcp/gateway.ts",
    "packages/platform/src/http/hono-app.ts",
    "packages/platform/src/research/publish-report.ts",
    "packages/platform/src/research/workflow/commit.ts",
    "packages/platform/src/mission/document-publish.ts",
    "packages/platform/src/migrate/inventory.ts",
    "packages/platform/tests/integration/db/share-token-uniqueness.test.ts",
    "packages/platform/src/http/middleware/__tests__/scoped-key.test.ts"
  ],
  "task_id": "AWD-001",
  "task_type": "FEATURE",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->
