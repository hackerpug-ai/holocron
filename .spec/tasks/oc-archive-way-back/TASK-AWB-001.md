================================================================================
TASK: AWB-001 - Bring a collected journal back into a copy of the old system without overwriting what it holds
================================================================================

TASK_TYPE:  MIGRATION
PRIORITY:   P0
POINTS:     5
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

> Proposed By: mastra-planner
> Sprint: oc-archive-way-back
> Effort: 3 (It writes the archive's changes over the old system's rows, and a wrong or partial write there loses the only copy that will be serving.)
> Covers: UC-MIGR-04/AC-2

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

A checked collection goes back into a restored copy of the old system in one step, with every replaced row kept and every revoked key recorded where the old door looks, and a comparison names anything that did not come back as collected.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never open a writable connection to anything but a copy the restore step made.
- Never replace a row without keeping the earlier version whole.
- Never leave a partly reconciled database: every row, revoked keys included, changes in one reconcileTransaction or none does.
- Never give a passing comparison while a document, source or file differs from the collection.
- Never print a whole share token, a key hash or a database password.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] A collection made through a real local door is back on a paused copy, and the old system's own reads show it.
- [ ] The revoked key is in revoked_client_keys, and no second table for revoked keys exists.
- [ ] A conflicting old-side edit stops the run with every row unchanged.
- [ ] An interrupted run and a repeated run are both shown to be safe.
- [ ] Each kind of difference is refused by name.
- [ ] Migration 0055 applies to a database at 0054, twice, without changing a row, and the inventory names its tables.
- [ ] The landed way-back and migration tests pass unchanged, the ones that need the fleet, Cloudflare preview and the old system's host included, before review.
- [ ] The snapshot-directory test ran on a real Postgres 18 cluster and was not skipped.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: Main has none of this task's code. Nothing in packages/platform can write the archive's changes back: openSource is read-only in every form. The checked collection, the old system's pause, the one transaction that may write through it and the list of revoked keys are landed. The old system still has no place for a replaced version of a document, or a record of which side serves.

Gap: The way back needs its two remaining tables before the switch, a safe way to put a collection into the old system, and a comparison that shows it arrived whole.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: Every kind of change comes back [PRIMARY]
  GIVEN: a restored and paused copy of the old system, and a collection from a window in which a document was saved and shared, an existing document updated, a link the old system still served withdrawn, a document delivered with sources and a figure, and a key revoked, all through real tools
  WHEN:  the collection is reconciled
  THEN:  the copy holds the same documents under the same ids, text, creation times and share state, with the delivered sources and the figure whose bytes match its hash; its own public article query opens the new link and not the withdrawn one, a word search finds the new text, and the revoked key is in revoked_client_keys, where the old system's door looks

AC-2: What the old system holds is not overwritten
  GIVEN: a copy with rows the collection does not name, and a document edited on the old side after the window started that differs from the archive's version
  WHEN:  the collection is reconciled
  THEN:  the run stops naming every such document and changes no row; without such an edit, unnamed rows and existing file bytes are unchanged, and the earlier version of each updated document is still held whole

AC-3: All or nothing, and safe to repeat
  GIVEN: a reconcile stopped partway, or one already finished
  WHEN:  it runs again, with the same collection or a later one of the same window
  THEN:  a stopped run has left no changed row, the same collection changes nothing more, and a later one brings only what is new without calling its own earlier writes a conflict

AC-4: What came back is compared with the whole collection
  GIVEN: a reconciled copy, then the same copy with a document changed, a withdrawn document made public again, a source missing or a figure altered
  WHEN:  the comparison runs
  THEN:  the first passes with a count for each class; each of the others is refused, naming the document, source or file that differs

AC-5: Only a copy can be written
  GIVEN: a request that names the live old system, an ssh source, a database on another host, or a database the restore step did not make, and separately a copy that is not paused
  WHEN:  a writable old side is asked for, or a reconcile is started
  THEN:  the first is refused before any connection is opened for writing, and the unpaused copy before any row or file is written; making a copy leaves its source unchanged, a snapshot directory included

AC-6: The old system is ready beforehand
  GIVEN: an old-system database at migration 0054 holding documents
  WHEN:  the platform's migrations run, and run again
  THEN:  the fallback tables exist, the application role can read but not change them, no existing row has changed, and the old-system inventory names both tables instead of calling them unknown; a copy without them is refused as not prepared


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/db/migrations/0055_way_back_fallback.sql (NEW)
- packages/platform/src/migrate/way-back/old-side.ts (NEW)
- packages/platform/src/migrate/way-back/reconcile.ts (NEW)
- packages/platform/src/migrate/way-back/verify.ts (NEW)
- packages/platform/src/migrate/inventory.ts (MODIFY)
- packages/platform/tests/integration/way-back/harness.ts (NEW)
- packages/platform/tests/integration/way-back/reconcile.test.ts (NEW)

writeProhibited:
- packages/platform/src/cli/commands/migrate.ts — AWB-002 edits it and may be running at the same time; this task adds no command.
- packages/platform/src/etl/corpus-write.ts — Live saves use it; call it as it is.
- packages/platform/src/cutover/ — That is the finished Convex cutover, not this move.
- packages/platform/src/migrate/archive-journal.ts — The landed collection. Open it with openCollection.
- packages/platform/src/mcp/ — The old system's door is landed and stays as it is.
- packages/platform/src/http/ — The old system's door is landed and stays as it is.
- packages/platform/src/db/migrations/0053_way_back_control.sql — Landed and already applied. prepareOldSystem replays it.
- packages/platform/tests/integration/db/share-token-uniqueness.test.ts — It no longer names a last migration, so 0055 needs no change there.
- packages/platform/src/way-back/ — The landed pause, revoked keys and in-force check. Import them; build no second copy.
- packages/platform/tests/integration/way-back/old-system/ — Landed tests and helpers. Import them, do not change them.
- packages/platform/src/db/migrations/0054_job_table_grants.sql — AWM-001's grants. Keep the two files apart.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Use the old system's own write and read code where it exists: BlobStore, writeDocumentCorpus, selectPublicArticle.
- Make every collection in the tests through a real local door and holo clients revoke; never insert a journal row.
- Give each test its own throwaway databases and drop them.
- Pass the commit hooks and commit the work.

Ask First:
- Any change to an existing old-system table, trigger or grant.
- Changing a table, exported name or rule in context.x-interface: AWB-003 and AWB-004 are planned on them.
- Settling a conflicting edit any other way than stopping and naming it.
- Leaving out or moving any landed migration check: the owner kept them all before review.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/platform/src/db/migrations/0055_way_back_fallback.sql (NEW): The fallback tables
- packages/platform/src/migrate/way-back/old-side.ts (NEW): Makes, prepares, opens and closes a writable copy, and reads and sets the serving side
- packages/platform/src/migrate/way-back/reconcile.ts (NEW): Applies a collection in one reconcileTransaction
- packages/platform/src/migrate/way-back/verify.ts (NEW): Compares what came back with the collection; verifyInForce decides what is in force
- packages/platform/src/migrate/inventory.ts (MODIFY): Names the two fallback tables among the old system's own records, beside way_back_control and revoked_client_keys
- packages/platform/tests/integration/way-back/harness.ts (NEW): A throwaway old system and a local archive holding the same documents
- packages/platform/tests/integration/way-back/reconcile.test.ts (NEW): Real changes, reconcile, conflicts, repeats and broken states

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/platform/src/etl/corpus-write.ts [PRIMARY PATTERN]
   - Lines: 60-215
   - Focus: Sources and passages for a document; which statements update an existing source
2. packages/platform/src/way-back/old-system-pause.ts
   - Focus: prepareOldSystem, and reconcileTransaction, which needs a paused copy and restores the pause in the same transaction
3. packages/platform/src/migrate/archive-journal.ts
   - Lines: 128-215, 296-365
   - Focus: The parts of a collection and their row shapes, and what openCollection has already checked
4. packages/platform/src/db/migrations/0042_fulcrum_evidence_immutability.sql
   - Focus: The guard on sources that reads tables a snapshot does not carry
5. packages/platform/tests/integration/way-back/old-system/collection.ts
   - Focus: Making a real collection through a local door, to extend in the harness

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- Printing or running the whole way back (AWB-003) and the rehearsal (AWB-004).
- Pausing the old system, refusing revoked keys and deciding what is in force. That code is landed; this task calls it.
- Reconciling research requests, delivery rows or chats.
- Opening the write path to the live old system (oc-switch-never-breaks-links).
- Deploying the platform.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- No path writes to a database the restore step did not make.
- All rows, revoked keys included, change in one reconcileTransaction, and every replaced row is kept whole.
- An old-side edit in the window stops the run by name with nothing changed.
- The comparison catches a reopened document, a missing source, an altered file and a changed document, and no copy of the landed pause, key or in-force code is built.
- Collections in the tests come from real product actions.

Should check:
- It works on a copy that has only the snapshot's eight tables.
- A second collection of the same window is not refused because of the first.
- Same bytes under a different file id do not break the figure.
- A copy made from a prepared database gets its own systemId and starts unpaused.
- Restoring from a snapshot directory writes nothing in it, shown by a test that ran and was not skipped.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Use test-first development with real dependencies. Report one test_summary with summary, changed_files, tests (command, result, output) and risks. Obtain independent review of the exact commit. Product verification follows landing.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** AWM-001 (migration 0054 before this 0055, and the two landed migration checks that fail on main without it; also Postgres 18 with pgvector on the build machine, which these tests start)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "exclusive_resources": [
    "packages/archive local wrangler dev port 8791"
  ],
  "guardrails": {
    "write_allowed": [
      "packages/platform/src/db/migrations/0055_way_back_fallback.sql (NEW)",
      "packages/platform/src/migrate/way-back/old-side.ts (NEW)",
      "packages/platform/src/migrate/way-back/reconcile.ts (NEW)",
      "packages/platform/src/migrate/way-back/verify.ts (NEW)",
      "packages/platform/src/migrate/inventory.ts (MODIFY)",
      "packages/platform/tests/integration/way-back/harness.ts (NEW)",
      "packages/platform/tests/integration/way-back/reconcile.test.ts (NEW)"
    ],
    "write_prohibited": [
      "packages/platform/src/cli/commands/migrate.ts (AWB-002 edits it and may be running at the same time; this task adds no command.)",
      "packages/platform/src/etl/corpus-write.ts (Live saves use it; call it as it is.)",
      "packages/platform/src/cutover/ (That is the finished Convex cutover, not this move.)",
      "packages/platform/src/migrate/archive-journal.ts (The landed collection. Open it with openCollection.)",
      "packages/platform/src/mcp/ (The old system's door is landed and stays as it is.)",
      "packages/platform/src/http/ (The old system's door is landed and stays as it is.)",
      "packages/platform/src/db/migrations/0053_way_back_control.sql (Landed and already applied. prepareOldSystem replays it.)",
      "packages/platform/tests/integration/db/share-token-uniqueness.test.ts (It no longer names a last migration, so 0055 needs no change there.)",
      "packages/platform/src/way-back/ (The landed pause, revoked keys and in-force check. Import them; build no second copy.)",
      "packages/platform/tests/integration/way-back/old-system/ (Landed tests and helpers. Import them, do not change them.)",
      "packages/platform/src/db/migrations/0054_job_table_grants.sql (AWM-001's grants. Keep the two files apart.)"
    ]
  },
  "requirements": [
    {
      "description": "Reconciling returns every content, asset, share and client-key change of the collection to the old system, readable through the old system's own reads.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "An old-side edit made in the window stops the whole reconcile by name, unnamed rows never change, and every replaced row is kept.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "The rows change in one transaction, and repeating or extending a reconcile is safe.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "The comparison reads every document with its share state, source and figure of the collection back from the old system and gives no pass while one differs. The verdict on withdrawals and revocations being in force stays with verifyInForce.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    },
    {
      "description": "The write path opens only a copy made by the restore step, reconciles only while that copy is paused, and making one never changes its source database or snapshot directory.",
      "id": "AC-5",
      "type": "acceptance_criterion"
    },
    {
      "description": "Migration 0055 only adds the fallback tables, applies safely twice, is named in the inventory, and a missing table is refused by name.",
      "id": "AC-6",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/platform/src/migrate/inventory.ts"
  ],
  "task_id": "AWB-001",
  "task_type": "MIGRATION",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->
