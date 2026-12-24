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

## Handoff

```json
{
  "commit_sha": "22ce772800bd9a6ca5070691b559cc098be71709",
  "task": "AWD-001",
  "test_summary": {
    "changed_files": [
      "packages/platform/src/db/migrations/0053_way_back_control.sql",
      "packages/platform/src/http/hono-app.ts",
      "packages/platform/src/http/middleware/__tests__/scoped-key.test.ts",
      "packages/platform/src/mcp/executor.ts",
      "packages/platform/src/mcp/gateway.ts",
      "packages/platform/src/migrate/inventory.ts",
      "packages/platform/src/research/publish-report.ts",
      "packages/platform/src/way-back/old-system-pause.ts",
      "packages/platform/tests/integration/db/share-token-uniqueness.test.ts",
      "packages/platform/tests/integration/way-back/old-system/background.test.ts",
      "packages/platform/tests/integration/way-back/old-system/control.test.ts",
      "packages/platform/tests/integration/way-back/old-system/database.ts",
      "packages/platform/tests/integration/way-back/old-system/doors.test.ts",
      "packages/platform/tests/integration/way-back/old-system/race.test.ts",
      "packages/platform/tests/integration/way-back/old-system/serve.ts",
      "packages/platform/tests/integration/way-back/old-system/service.ts"
    ],
    "risks": [
      "unset JINA_API_KEY; pnpm vitest run --project integration --maxWorkers=1 packages/platform/tests/integration/sprint19-mcp-rehost.test.ts — Full Sprint 19 ran with external search credentials unset. Candidate 11 failed | 3 passed (14). Base 4e60eeb6b80aed56805169a6556e0a735e26ad65 12 failed | 2 passed (14). All 11 candidate failures reproduced on base. Its additional failure was active cancellation returning CONFIGURATION_ERROR without a provider key. The fix handles cancellation before provider lookup.",
      "unset JINA_API_KEY; pnpm vitest run --project integration --maxWorkers=1 packages/platform/tests/integration/sprint19-mcp-rehost.test.ts — Candidate and base 4e60eeb6b80aed56805169a6556e0a735e26ad65 both returned \"SyntaxError: Unexpected token 'e', \\\"event: mes\\\"... is not valid JSON\" for eight tests that parse SSE as JSON. They were \"serves initialize and tools/list over stateless Streamable HTTP\", \"fails closed on missing key and foreign origin\", \"strict predicate classifies each failure class\", \"executes initialize, list, and a tool call over real stdio\", \"executes every manifest tool through the real HTTP gateway\", \"runs shop_products through a real retailer search and persists its result\", \"runs findRecommendations through the real search service\" and \"executes document tools against real Postgres\".",
      "unset JINA_API_KEY; pnpm vitest run --project integration --maxWorkers=1 packages/platform/tests/integration/sprint19-mcp-rehost.test.ts — validates every frozen success fixture against the shared output schema. Candidate and base 4e60eeb6b80aed56805169a6556e0a735e26ad65 each returned \"AssertionError: expected [ …(49) ] to have a length of 45 but got 49\".",
      "unset JINA_API_KEY; pnpm vitest run --project integration --maxWorkers=1 packages/platform/tests/integration/sprint19-mcp-rehost.test.ts — cutover gate requires PLATFORM_IT. Candidate and base 4e60eeb6b80aed56805169a6556e0a735e26ad65 each expected child output to contain 'PLATFORM_IT' and received 'No test files found, exiting with code 1'. The child unsets PLATFORM_IT, which excludes the file from collection.",
      "unset JINA_API_KEY; pnpm vitest run --project integration --maxWorkers=1 packages/platform/tests/integration/sprint19-mcp-rehost.test.ts — queues creator transcript jobs against real Postgres. Candidate and base 4e60eeb6b80aed56805169a6556e0a735e26ad65 each returned 'PostgresError: insert or update on table \"subscription_content\" violates foreign key constraint \"subscription_content_source_id_fkey\"'.",
      "pnpm vitest run --project integration --maxWorkers=1 packages/platform/tests/integration/sprint29-write-fence-red.test.ts -t 'TC-(5|14|15|16):|H-04:' — TC-5: MCP mutation-tool inventory count equals 21 from manifest side_effects. Candidate and base 4e60eeb6b80aed56805169a6556e0a735e26ad65 each returned 'AssertionError: expected 25 to be 21 // Object.is equality' and '1 failed | 4 passed | 12 skipped (17)'. The pinned test needs a separate update to follow the manifest. This filter excluded TC-1 through TC-4 and TC-6 through TC-13.",
      "R3. Independent review of 57842717ebfe62a4700ef9a08c652eb8f7ae7b8f and base 4e60eeb6b80aed56805169a6556e0a735e26ad65 ran the full sprint29-write-fence-red.test.ts suite. Equivalent command is pnpm vitest run --project integration packages/platform/tests/integration/sprint29-write-fence-red.test.ts. TC-7: executePostgresMcpTool resolves without MIGRATION_READ_ONLY for every mutation tool when unfenced. Both logs report 'deep_research_control: non-success error invalid input syntax for type uuid: \"undefined\"', 'shop_products: non-success error RETAILER_ERROR: search: HTTP 402; amazon: HTTP 402' and 'regenerate_transcript: non-success error NOT_FOUND: content does not exist'. Both show 3 failed | 10 passed | 4 skipped (17). Evidence is in review-cycle-1/{cand,base}-sprint29-write-fence-red.log. My local filters excluded this external-provider case.",
      "pnpm vitest run --project integration --maxWorkers=1 packages/platform/tests/integration/sprint29-write-fence-red.test.ts -t 'TC-(1|2|3|4|6|8|9):' — TC-9: createMcpServer store_document handler returns isError + MIGRATION_READ_ONLY when fenced. Candidate and base 4e60eeb6b80aed56805169a6556e0a735e26ad65 each returned 'AssertionError: gateway isError expected true, got \"event: message' and 'expected false to be true // Object.is equality', with '1 failed | 6 passed | 10 skipped (17)'. Both SSE frames contain isError=true and MIGRATION_READ_ONLY. The pinned test parses plain JSON. Decode SSE in a separate test change. This filter excluded TC-5, TC-7, TC-10 through TC-16 and H-04.",
      "pnpm vitest run --project integration --maxWorkers=1 packages/platform/tests/integration/sprint31-{migration-truth,no-runtime-ddl}.test.ts — sprint31-migration-truth.test.ts, freshNamespaceMigratesToCompleteSchema (AC-1). Candidate and base 4e60eeb6b80aed56805169a6556e0a735e26ad65 each returned 'AssertionError: expected 4 to be 3 // Object.is equality' and '2 failed | 1 passed (3)'. Both include research_web_calls. All 54 candidate migrations and all 53 base migrations had distinct ledger entries. Review the older schema expectation separately.",
      "pnpm vitest run --project integration --maxWorkers=1 packages/platform/tests/integration/sprint31-{migration-truth,no-runtime-ddl}.test.ts — sprint31-no-runtime-ddl.test.ts, platformOperatesWithoutCreatePrivilege (AC-3). Candidate and base 4e60eeb6b80aed56805169a6556e0a735e26ad65 each returned 'AssertionError: jobs:run-all raised 42501', 'permission denied for table tasks' and '2 failed | 1 passed (3)'. The same jobs lacked grants on both revisions. Existing job permissions are outside AWD-001.",
      "pnpm exec tsc --noEmit -p packages/platform/tsconfig.src.json — packages/platform/src/web/link-check.ts(284,35). Candidate and base 4e60eeb6b80aed56805169a6556e0a735e26ad65 each exited 2 with \"error TS2504: Type 'ReadableStream<Uint8Array<ArrayBuffer>>' must have a '[Symbol.asyncIterator]()' method that returns an async iterator.\" Stream typing is outside AWD-001. The project uses tsgo.",
      "The focused R1 reproduction selected only active retailer cancellation, excluding the other 13 Sprint 19 tests. The R4 reproduction selected only the queued writer, excluding six control tests. Both files subsequently ran unfiltered. The first full unit run timed out at 5000 ms in 'maps all six registered selectors to distinct artifacts and pinned launches' under concurrent load. The same unit command passed alone with unchanged timeouts.",
      "The trigger takes ROW SHARE through SELECT FOR SHARE using owner privileges. An EXCLUSIVE lock on the singleton control table queues the switch without blocking ordinary reads. Writers already holding a lock must finish. Reconciliation keeps the temporary unpause private to its transaction.",
      "Validation used disposable local PostgreSQL 18 with pgvector. No live deployment, production reads, remote Cloudflare operations, fleet, browser or live Convex checks ran. The temporary database container was removed. Mounted Ship Commander tools were unavailable. No merge, push or deployment occurred.",
      "Before implementation the tests found missing triggers, HTTP 422 in place of 423 or 503, and a title saved without its text. Migration 0053, admission and trigger error handling, and a single UPDATE resolved them. Earlier focused checks selected one manifest case or one rejected edit, omitting the other four door cases or two race cases. The final old-system run used no filter."
    ],
    "summary": "AWD-001 implements a database pause, snapshot preparation, transactional reconciliation and atomic document edits. R1 reproduced at 57842717e with a missing cancelled session while base passed. Commit c692f4c3b checks cancellation before awaiting admission and records an in-flight cancellation before contacting the retailer. Other signal handlers needed no change. R4 reproduced a later file write overtaking a queued pause. Commit 22ce77280 queues the switch with an EXCLUSIVE table lock. All 16 old-system tests passed and six 12-writer trials had zero late commits. R2 baseline failures remain outside scope. R3 adds the omitted TC-7 evidence and filter exclusions.",
    "tests": [
      {
        "command": "pnpm vitest run --project integration --maxWorkers=1 packages/platform/tests/integration/way-back/old-system",
        "output": "Test Files 4 passed (4). Tests 16 passed (16). Exit 0.",
        "result": "pass"
      },
      {
        "command": "bun /tmp/awd001-26ab/rem-load.ts",
        "output": "12 writers, three autocommit trials at 66, 62 and 66 ms and three 20 ms transaction trials at 65, 66 and 63 ms. Each reported 12 refused and 0 late commits. Exit 0.",
        "result": "pass"
      },
      {
        "command": "unset JINA_API_KEY; pnpm vitest run --project integration --maxWorkers=1 packages/platform/tests/integration/sprint19-mcp-rehost.test.ts -t 'rejects an already-cancelled|cancels an active retailer'",
        "output": "2 passed | 12 skipped (14). Only pre-dispatch and active retailer cancellation ran. The filter excluded all other Sprint 19 cases, which also ran in the full suite reported under risks.",
        "result": "pass"
      },
      {
        "command": "bun -e '\nimport {withDatabase} from \"./packages/platform/tests/integration/way-back/old-system/database.ts\";\nimport {pauseOldSystem} from \"./packages/platform/src/way-back/old-system-pause.ts\";\nawait withDatabase(async ({url})=>{\n await pauseOldSystem(url);\n const result=Bun.spawnSync([\"/tmp/awd001-26ab/node_modules/.bin/mcp-inspector\",\"--cli\",\"-e\",\"DATABASE_URL=\"+url,\"-e\",\"HOLO_DANGEROUS_ALLOW_PROD_DB=1\",\"-e\",\"HOLO_SECRETS_PATH=/tmp/awd001-26ab/empty.yaml\",\"bun\",\"packages/platform/src/cli/holo.ts\",\"mcp:stdio\",\"--method\",\"tools/call\",\"--tool-name\",\"store_document\",\"--tool-arg\",\"title=Inspector\",\"--tool-arg\",\"content=probe\"],{env:{...process.env,DATABASE_URL:url,HOLO_DANGEROUS_ALLOW_PROD_DB:\"1\"}});\n const output = result.stdout.toString();\n console.info(\"MCP Inspector exit\",result.exitCode,output.slice(-1100),result.stderr.toString().slice(-300));\n const payload=JSON.parse(output);\n const refusal=JSON.parse(payload.content[0].text);\n if(result.exitCode!==5 || payload.isError!==true || refusal.code!==\"ARCHIVE_READ_ONLY\" || !refusal.message.startsWith(\"The archive is moving.\") || !refusal.action) throw new Error(\"Inspector refused unexpectedly\");\n});'",
        "output": "Assertion wrapper exit 0. MCP Inspector exit 5 (tool_is_error), isError=true, ARCHIVE_READ_ONLY. The archive is moving. Writes are paused and this change was not saved; reading still works. Try again later.",
        "result": "pass"
      },
      {
        "command": "pnpm seed:e2e",
        "output": "status: OK. Exit 0.",
        "result": "pass"
      },
      {
        "command": "pnpm vitest run --project integration --maxWorkers=1 packages/platform/tests/integration/db/share-token-uniqueness.test.ts",
        "output": "4 passed (4). Exit 0.",
        "result": "pass"
      },
      {
        "command": "DATABASE_URL=postgres://127.0.0.1:9/holocron_nonprod PLATFORM_IT=0 bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts -t 'RN_KEY PATCH'",
        "output": "1 pass, 0 fail. Only RN_KEY PATCH ran with the closed local port. The other 48 scoped-key tests were filtered out.",
        "result": "pass"
      },
      {
        "command": "PLATFORM_IT=0 bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts -t 'RN_KEY PATCH'",
        "output": "1 pass, 0 fail. Only RN_KEY PATCH ran with local Postgres. The other 48 scoped-key tests were filtered out.",
        "result": "pass"
      },
      {
        "command": "pnpm vitest run --project integration --maxWorkers=1 packages/platform/tests/integration/sprint29-r3-h02-mission-worker-fence.test.ts",
        "output": "6 passed (6). Exit 0.",
        "result": "pass"
      },
      {
        "command": "pnpm vitest run --project integration --maxWorkers=1 packages/platform/tests/integration/sprint30-rollback-drill.test.ts -t 'five write surfaces blocked|after durable re-arm'",
        "output": "2 passed | 6 skipped (8). Excluded AC-1, AC-2-negative, AC-3, AC-4, AC-5 and GATE-FIX-drill-fence-precondition AC-1.",
        "result": "pass"
      },
      {
        "command": "unset PLATFORM_IT HOLO_VERIFY_BASE_URL; corepack pnpm@9.15.4 exec vitest run --project unit --maxWorkers=1",
        "output": "Test Files 114 passed | 5 skipped (119). Tests 819 passed | 31 skipped (850). Exit 0.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run lint",
        "output": "Checked 1851 files in 31s. No fixes applied. Found 739 warnings. Found 224 infos. Exit 0.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run typecheck",
        "output": "tsgo --noEmit exited 0.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/platform run typecheck",
        "output": "tsgo --noEmit -p tsconfig.src.json exited 0.",
        "result": "pass"
      },
      {
        "command": "pnpm exec tsgo --noEmit -p /tmp/awd001-26ab/check.json",
        "output": "Exit 0 with no diagnostics for the new integration tests.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run fallow:boundaries",
        "output": "No issues found (2.03s). Exit 0.",
        "result": "pass"
      },
      {
        "command": "git diff --check 4e60eeb6b80aed56805169a6556e0a735e26ad65 HEAD",
        "output": "Exit 0 with no output.",
        "result": "pass"
      }
    ]
  }
}
```
