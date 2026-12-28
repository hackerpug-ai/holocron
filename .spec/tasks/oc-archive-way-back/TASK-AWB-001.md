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

## Handoff

```json
{
  "commit_sha": "2625066cde0bc1527bf971c60ad79fd3dc3659dd",
  "task": "AWB-001",
  "test_summary": {
    "changed_files": [
      "packages/platform/src/db/migrations/0055_way_back_fallback.sql",
      "packages/platform/src/migrate/inventory.ts",
      "packages/platform/src/migrate/way-back/old-side.ts",
      "packages/platform/src/migrate/way-back/reconcile.ts",
      "packages/platform/src/migrate/way-back/verify.ts",
      "packages/platform/tests/integration/way-back/harness.ts",
      "packages/platform/tests/integration/way-back/reconcile.test.ts"
    ],
    "risks": [
      "RED on 669bb380 with the new tests before production edits. PLATFORM_IT=1 pnpm exec vitest run --project integration --no-file-parallelism --reporter=verbose packages/platform/tests/integration/way-back/reconcile.test.ts -t 'AC-1 reuses|AC-2 repairs|AC-4 names stale|AC-4 refuses stale' exited 1 with 4 failed and 17 filtered. Full-text search still found heron, a fourth source appeared for three documents and the subsequent MCP update raised 23505 on sources_content_hash_uidx. Comparison missed both an extra live source and stale text on the current source. Manual title correction left the source titled Kept.",
      "The initial unfiltered RED run exited 1 with 5 failed and 16 passed. It also exposed a UUID versus text join in the new test. That join was corrected before the focused RED run. The unchanged AC-1 assertion saw both old and new drafts.",
      "The first migration replay setup exited 1 because seed:e2e picked up 0055 before the first measured migration. Repeated on a fresh private database with the same override through 0054 for both setup commands.",
      "The first snapshot run exited 1 with 21 passes and the public-schema case skipped after pg_ctl failed at startup. The long macOS temporary path put the socket beyond the path limit. Repeated both unchanged files under a shorter private TMPDIR.",
      "The first combined way-back and archive-journal run exited 1 with 57 passed and 8 skipped after store_document failed during old-system/verify.test.ts setup. The separate focused command overlapped and both harnesses use port 8791. The Worker error was suppressed so the precise cause is unconfirmed. The repeat had exclusive use of the archive port.",
      "The task's $0.60 example understated the cost of 51.2 million dimensions at $0.01 per million. The reservation kept the specified 25,000 vectors per listing and covered $0.512 for Vectorize, $0.09 for R2 and $0.01 for D1.",
      "The cost is a conservative usage estimate before free allowances, based on the sprint's q-01-04 list rates. Both Vectorize ID listings were priced as full queries. No invoice was available. The reader compares with each service independently. It does not establish a one-to-one relationship between 16,733 preview vector IDs and 78 D1 passages.",
      "The optional read-only fixture observer hit startup and shutdown between samples. It captured the final 220/220 embeddings directly for Foundation and the isolated diagnostic. Inventory's last sample was during the embedding pass. Its successful seed requires zero null or wrong-dimension vectors.",
      "Redacted evidence under /private/tmp/awb1fix.lBH3kEE5 includes red.log, red2.log, green.log, focushead.log, snap.log, snapshort.log, wayback.log, waybacksolo.log, diag.log, pair.log and counts.log. No live writes, service interruption, release, merge or push. The sprint driver owns closing t3v and preparing independent review.",
      "The installed post-commit hook also reported updating home-one and running skillshare sync outside the task worktree.",
      "AWB-001-A1 remains advisory. Comparison tolerates archive title propagation to non-self sources when the collected title matches the document. It cannot distinguish previously held sources from ones inserted during reconciliation without provenance.",
      "An interruption can leave unreferenced content-addressed bytes on the copy. Database changes roll back together.",
      "AWB-001-A2 concerns the retired Supabase-to-Convex check. Its previous identical failures are preserved below. It was outside the passing cycle-1 command list and was not rerun in remediation.",
      "AC-4 regression before the fix failed when running PLATFORM_IT=1 pnpm exec vitest run --project integration --no-file-parallelism --reporter=verbose packages/platform/tests/integration/way-back/ packages/platform/tests/integration/archive-journal/ (before the AC-4 fix). 60 passed and the new regression failed. Comparison returned [] after a source reused by hash lost its URL and text and moved to a different document.",
      "Unseeded share-token check failed when running PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/db/share-token-uniqueness.test.ts (initial unseeded cluster). 2 failed and 2 passed. Missing the required subject documents and all 19 fixture rows.",
      "Retired migration validation on candidate and baseline failed when running PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/validate-migration.test.ts. Extra retired Supabase-to-Convex suite failed identically on 669bb380 and the d7b5ad4fe baseline. Both had 8 passes and 1 failure because packages/platform/scripts/validate-migration is absent. The script is outside the seven authorized paths.",
      "Worktree lint before export failed when running pnpm run lint (worktree). Exit 1. Biome ignored the .cache path and processed zero files.",
      "Attempt 1 failed when running foundation.test.ts and inventory.test.ts (attempt 1 on 45303bebbd1aa72b5db9b667340906cef8d83edf, preserved in cycle-1.blocked.json). Exit 1 with 25 passed, 1 failed and 9 skipped. The fleet refused both fixture seeds on port 4545 and SSH inventory exited 4. The local copy stage passed separately. The original zero-budget reservation was refused with exit 3. No preview request ran.",
      "Attempt 2 failed when running PLATFORM_IT=1 FLEET_URL=\"http://127.0.0.1:54685/v1\" pnpm exec vitest run --project integration packages/platform/tests/integration/migrate/foundation.test.ts packages/platform/tests/integration/migrate/inventory.test.ts. Attempt 2 on 669bb380 exited 1. Inventory passed 27/27. Foundation seed:e2e exited 1 before all eight cases, which were skipped. The harness suppressed the child error. Preview remained unused."
    ],
    "summary": "AWB-001-F1 and AWB-001-F2 repaired in 2625066cde0bc1527bf971c60ad79fd3dc3659dd. All four new regressions failed against 669bb380 on real local archive data before the production edits. F1 now derives rounded and floored milliseconds from the full PostgreSQL timestamp, reuses the existing document source ID and defaults to MCP rounding. Tests exercise 499 and 500 microseconds and a floored ETL source at 750 microseconds. Only the replacement text is searchable and a later old-system update_document succeeds. Comparison names stale live passages on duplicate or current sources. F2 shares the document kind, document ID, hash, URL and null-safe title check across reconciliation and verification. After manual agreement on a title-only conflict, the source is repaired, comparison is clean and a repeat leaves rows unchanged. The unchanged corpus writer runs in the paused copy transaction. Conflict refusal, displaced rows, unrelated sources and rollback remain covered. The full AWB-001 change also includes migration 0055, inventory registration and restored-copy controls. All required checks passed on this commit, including 65/65 way-back and journal cases, 22/22 snapshot cases, 35/35 serial migration cases and 2/2 in one paid read-only preview run. RED results, setup failures and prior-attempt history are preserved in risks.",
    "tests": [
      {
        "command": "PLATFORM_IT=1 pnpm exec vitest run --project integration --no-file-parallelism --reporter=verbose packages/platform/tests/integration/way-back/reconcile.test.ts",
        "output": "Exit 0. GREEN before commit in 100.59 seconds and again on 2625066c in 116.29 seconds. All 21 reconciliation cases passed unskipped. AC-1 checked search and subsequent update_document, AC-4 detected stale passages on duplicate and current sources, AC-2 verified conflict refusal, title repair and repeat with unchanged rows. AC-5 exercised PostgreSQL 18 with pgvector and all seven snapshot assertions.",
        "result": "pass"
      },
      {
        "command": "git commit -m 'fix(migrate): reuse document corpus identities and verify live passages for AWB-001 AC-1/2/4' && git rev-parse HEAD && git diff --check d7b5ad4fe HEAD",
        "output": "Exit 0. 2625066cde0bc1527bf971c60ad79fd3dc3659dd. Normal repository lint, types, platform typecheck and boundary hooks passed. Committed tree 1b145f9a3e7b542bf3df3e607dfb4c9930f701fa matches the tested tree. Only the four authorized files changed from 669bb380.",
        "result": "pass"
      },
      {
        "command": "bun -e 'import {checkMigrationOrdinals} from \"./packages/platform/src/db/migrate.ts\";const r=await checkMigrationOrdinals();console.log(r.ok,r.files.length,r.files.at(0),r.files.at(-1),r.errors.length);if(!r.ok||r.files.length!==56||r.errors.length)process.exit(1)' && git diff --exit-code d7b5ad4fe HEAD -- packages/platform/src/db/migrations ':(exclude)packages/platform/src/db/migrations/0055_way_back_fallback.sql'",
        "output": "Exit 0. 56 consecutive migrations from 0000 to 0055. No changes to earlier migrations.",
        "result": "pass"
      },
      {
        "command": "HOLO_MIGRATIONS_DIR set to 0000 through 0054 for both bun packages/platform/src/cli/holo.ts db:migrate --json and seed:e2e --reset --json, then db:migrate --json twice with the full migrations and db:verify --merges --json",
        "output": "Exit 0. PostgreSQL 18.6 with pgvector 0.8.7. First run applied only 0055, second applied nothing. Row fingerprints and xmin matched for all 131 prior rows, including 55 migration records. holocron_app has only SELECT on both new tables.",
        "result": "pass"
      },
      {
        "command": "bun packages/platform/src/cli/holo.ts db:migrate --json && bun packages/platform/src/cli/holo.ts db:verify --merges --json && DB_IT=1 bun test packages/platform/tests/integration/{db-migrate,merges-collapsed}.test.ts",
        "output": "CLI migration and merge verification both exited 0. All 7 Bun tests passed with 48 assertions.",
        "result": "pass"
      },
      {
        "command": "bun packages/platform/src/cli/holo.ts seed:e2e --reset --json, then PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/db/share-token-uniqueness.test.ts",
        "output": "Exit 0. 4/4 passed on isolated holocron_nonprod at 127.0.0.1:55412 after seeding 19 documents and 19 share tokens.",
        "result": "pass"
      },
      {
        "command": "PLATFORM_IT=1 pnpm exec vitest run --project integration --no-file-parallelism --reporter=verbose packages/platform/tests/integration/{sprint31-migration-truth,sprint31-no-runtime-ddl,sprint31-queue-schema-reconciled,research-migration-0039}.test.ts",
        "output": "Exit 0. 13/13 passed across four files.",
        "result": "pass"
      },
      {
        "command": "PLATFORM_IT=1 pnpm exec vitest run --project integration --no-file-parallelism --reporter=verbose packages/platform/tests/integration/migrate/{snapshot-ownership,snapshot-public-schema}.test.ts",
        "output": "Exit 0 in 208.94 seconds with a short private TMPDIR. 22/22 passed including the real public-schema restore, 21 ownership and local D1 cases. No skips.",
        "result": "pass"
      },
      {
        "command": "PLATFORM_IT=1 pnpm exec vitest run --project integration --no-file-parallelism --reporter=verbose packages/platform/tests/integration/{sprint31-cron-side-effects,sprint31-cron-schedule,sprint27-backup-heartbeat-migrate,service/role-bind-migrate-owner}.test.ts",
        "output": "Exit 0. 9/9 passed across four additional regression suites.",
        "result": "pass"
      },
      {
        "command": "pnpm test:unit",
        "output": "Exit 0. 115 test files passed, 5 skipped. 820 tests passed, 31 skipped, 0 failed.",
        "result": "pass"
      },
      {
        "command": "pnpm run typecheck, pnpm -C packages/platform run typecheck, pnpm -C packages/platform run typecheck:contract",
        "output": "All three exited 0. The contract surface was clean. It printed the known non-contract diagnostics for ImportMeta.main and graphile-worker.",
        "result": "pass"
      },
      {
        "command": "pnpm run lint on git archive HEAD and d7b5ad4fe, plus pnpm exec biome check --error-on-warnings on the six changed TypeScript files",
        "output": "Exit 0. All 15,662 exported tracked paths matched the candidate. Lint processed 1,882 files with 737 warnings and 224 infos, matching the baseline totals. All six changed TypeScript files passed with no warnings.",
        "result": "pass"
      },
      {
        "command": "fallow --version && pnpm fallow:boundaries",
        "output": "Exit 0. Signed Fallow 3.20.0 from the offline cache found no violations across 927 entry points. It warned that three parent-relative web entry points were skipped.",
        "result": "pass"
      },
      {
        "command": "PLATFORM_IT=1 pnpm exec vitest run --project integration --no-file-parallelism --reporter=verbose packages/platform/tests/integration/way-back/ packages/platform/tests/integration/archive-journal/",
        "output": "Exit 0 in 419.54 seconds. All 11 files and 65/65 cases passed with no skips. Reconciliation 21, abandonment 9, old system 30, archive journal 5. AC-5 restored a real PostgreSQL 18 snapshot with seven assertions. The two missing-category messages correspond to the deliberate column rename in old-system/verify.test.ts:223–228.",
        "result": "pass"
      },
      {
        "command": "FLEET_URL=http://127.0.0.1:54120/v1 via buildFixtureWorld (bin/holo db:migrate --json and bin/holo seed:e2e --reset --search-corpus --json), GET /v1/models, POST /v1/embeddings, ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=5 holocron true",
        "output": "CLI commands and preflight exited 0. The isolated diagnostic took 49.261 seconds. It produced 200 documents, 220 passages, 220 real 1,024-dimensional embeddings, zero nulls and three files. The loopback route advertised qwen3-embedding and returned a finite nonzero 1,024-dimensional vector. SSH succeeded.",
        "result": "pass"
      },
      {
        "command": "git rev-parse HEAD && git status --porcelain && git diff --exit-code d7b5ad4fe HEAD -- packages/platform/tests/integration/migrate packages/platform/src/migrate/destination.ts packages/archive/wrangler.jsonc",
        "output": "Exit 0. Clean 2625066cde0bc1527bf971c60ad79fd3dc3659dd. Migration tests, fixture harness, destination reader and archive preview configuration unchanged from d7b5ad4fe.",
        "result": "pass"
      },
      {
        "command": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t MOVE-COPY-STAGE-RESUME",
        "output": "Exit 0. MOVE-COPY-STAGE-RESUME passed in the local run. Only the preview case was filtered out. No preview reads.",
        "result": "pass"
      },
      {
        "command": "PLATFORM_IT=1 FLEET_URL=\"http://127.0.0.1:54120/v1\" pnpm exec vitest run --project integration --no-file-parallelism packages/platform/tests/integration/migrate/foundation.test.ts packages/platform/tests/integration/migrate/inventory.test.ts",
        "output": "Exit 0 in 126.63 seconds. Both files passed serially, Foundation 8/8 and Inventory 27/27, 35/35 unskipped. Both fixtures seeded 200 documents via the real fleet. The seed rejects any null or wrong dimension. A separate read confirmed 220/220 at 1,024 dimensions in Foundation. The inventory CLI exited 0 over SSH, with 1,902 documents and 1,155/1,155 file objects found (503,549,928 bytes). Foundation confirmed PostgreSQL refused UPDATE under read-only SSH.",
        "result": "pass"
      },
      {
        "command": "python3 ~/Projects/brain/tools/run-terms/run_terms.py show --sprint-dir /Users/admin/.cache/agent-work/worktrees/holocron-sprint-oc-archive-way-back/.spec/tasks/oc-archive-way-back",
        "output": "Exit 0 after the zero-cost checks and 35/35 serial cases. Owner approval q-01-07 covers this read-only preview under $20. Prior settlement 3b3d573d used $0.342701337, leaving $19.657298663.",
        "result": "pass"
      },
      {
        "command": "python3 ~/Projects/brain/tools/run-terms/run_terms.py reserve --sprint-dir /Users/admin/.cache/agent-work/worktrees/holocron-sprint-oc-archive-way-back/.spec/tasks/oc-archive-way-back --task AWB-001 --for 'Cloudflare preview copy comparison (AWB-001 remediation)' --usd 0.612 --bound '6 D1 counts up to 10M rows at $0.001/1M = $0.01. Two R2 listings up to 20,000 Class A pages at $4.50/1M = $0.09. Two full Vectorize listings conservatively priced as 25,000 vectors each x 1,024 dimensions x 2 = 51.2M dimensions at $0.01/1M = $0.512. Last run had 497 D1 rows, 2 R2 calls and 16,733 IDs per listing. Full allowance $0.612 within $19.657298663 left.'",
        "output": "Exit 0. Reserved $0.612 as beadd85d before the read. Available balance during the reservation was $19.045298663.",
        "result": "pass"
      },
      {
        "command": "PLATFORM_IT=1 doppler run -p holocron -c dev -- pnpm exec vitest run --project integration --retry=0 packages/platform/tests/integration/migrate/copy-contract.test.ts",
        "output": "Exit 0 in 38.89 seconds. One invocation, 2/2 passed, no skips or retries. MOVE-COPY-DESTINATION-READER matched 78 documents, 16,733 vector IDs and one R2 object by key and size. D1 also held 78 passages, 260 sources, 2 document assets and 1 file object. MOVE-COPY-STAGE-RESUME checked ordering, resuming after SIGKILL, replacing a deleted output and rejecting a tampered bundle.",
        "result": "pass"
      },
      {
        "command": "python3 ~/Projects/brain/tools/run-terms/run_terms.py settle --sprint-dir /Users/admin/.cache/agent-work/worktrees/holocron-sprint-oc-archive-way-back/.spec/tasks/oc-archive-way-back --id beadd85d --usd 0.342701337 --source 'AWB-001 2625066c copy-contract witnesses. Cloudflare list overage rates per q-01-04-preview-cost-bound.json, before included usage. D1 78+78+78+260+2+1 = 497 rows at $0.001/1M. R2 1+1 objects, 2 Class A lists at $4.50/1M. Vectorize 16733+16733 IDs x 1024 = 34269184 dimensions at $0.01/1M conservatively treating both list-vectors scans as queries. Usage estimate, no invoice.'",
        "output": "Exit 0. Settled beadd85d immediately at $0.342701337 using measured counts and the recorded list rates. Cumulative estimated spend $0.685402674.",
        "result": "pass"
      },
      {
        "command": "python3 ~/Projects/brain/tools/run-terms/run_terms.py show --sprint-dir /Users/admin/.cache/agent-work/worktrees/holocron-sprint-oc-archive-way-back/.spec/tasks/oc-archive-way-back",
        "output": "Exit 0. Both reservations have settled costs. $19.314597326 remains under the $20 cap.",
        "result": "pass"
      },
      {
        "command": "git rev-parse HEAD && git status --porcelain && git diff --check d7b5ad4fe HEAD && git diff --name-only d7b5ad4fe HEAD",
        "output": "Exit 0. Clean 2625066cde0bc1527bf971c60ad79fd3dc3659dd after preview. Seven authorized paths versus d7b5ad4fe, four versus 669bb380. The disposable PostgreSQL cluster stopped and temporary data directories were removed.",
        "result": "pass"
      }
    ]
  }
}
```
