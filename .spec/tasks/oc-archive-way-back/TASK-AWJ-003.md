================================================================================
TASK: AWJ-003 - Let the operator pause the archive and take the journal and its files whole, or be told what is missing
================================================================================

TASK_TYPE:  FEATURE
PRIORITY:   P0
POINTS:     8
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

> Proposed By: cloudflare-workers-planner
> Sprint: oc-archive-way-back
> Effort: 3 (The collection is all the old system gets back, so a class or file it drops without saying so is lost when the archive stops serving.)
> Covers: UC-MIGR-04/AC-2

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

With holo archive the operator starts the journal window, pauses and resumes the archive, sees where it stands, and collects every journaled change with its documents, sources and file bytes into one checked directory, or is told which class is missing.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never write to D1 or R2 from status or collect; the other verbs write only archive_control.
- Never leave out a class, row or file without exiting 1 and naming it.
- Never leave a partial directory at the output path.
- Never print a whole share token, a key hash or a credential; keep the directory readable by its owner only.
- Never accept the production archive as a target.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] Every verb works on a local archive and is driven through bin/holo.
- [ ] A collection made after real changes holds all four classes, and its file bytes match their hashes.
- [ ] Each kind of missing item is named and exits 1.
- [ ] Collecting twice changes nothing in the archive.
- [ ] The module the migration runner imports exports the names in context.x-interface.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: After AWJ-001 the archive records its changes and can be paused by a row, but nothing sets that row or reads the journal. holo links shows the pattern: --env or --local, with production refused. The Cloudflare client can already query D1 and fetch R2 objects.

Gap: The migration runner needs one checked, complete copy of the window to reconcile, and the operator needs commands to start, pause and look.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: The collection holds every change, whole [PRIMARY]
  GIVEN: a window in which a document was saved, updated, shared and withdrawn, a figure-bearing document was delivered with sources, and a key was revoked, all through real tools and holo clients revoke, and then a pause
  WHEN:  the operator collects
  THEN:  the command exits 0 and the directory holds what context.x-interface lists: every journal row in order, the current documents with their sources, the figure whose bytes match its hash, the withdrawn token, the revoked key's hash, and the delivery listed as not reconciled

AC-2: Something missing is named, never skipped
  GIVEN: a window whose figure bytes are gone or altered, whose document row is gone, whose numbers have a gap, or an archive showing a document, figure or revocation made in the window that has no journal row
  WHEN:  the operator collects
  THEN:  the command exits 1, names each class that is missing and its subject, and leaves nothing at the output path that could pass for a collection

AC-3: The window has a clear start
  GIVEN: an archive with journal rows from loading its snapshot
  WHEN:  the operator starts the journal, changes are made, and he starts it again
  THEN:  only changes after the start belong to the window; the second start is refused with the window's id and row count, and goes ahead only when he names that window to replace

AC-4: Collecting needs a window and a pause
  GIVEN: an archive with no window, or one that is not paused
  WHEN:  the operator collects
  THEN:  the command exits 2 naming what is needed, and nothing is read out or written

AC-5: Collecting changes neither side
  GIVEN: a paused archive
  WHEN:  the operator checks the status and collects twice
  THEN:  every row and object in the archive is unchanged, no other system is contacted, and both collections hold the same rows and files

AC-6: Production and secrets stay out of reach
  GIVEN: the operator's terminal
  WHEN:  he names the production archive or an unknown one, or any command prints its result or an error
  THEN:  the target is refused before any request, and no output holds a whole share token, a key hash or a Cloudflare credential

AC-7: A damaged collection is refused
  GIVEN: a finished collection with one part changed, cut short or removed
  WHEN:  the migration runner opens it
  THEN:  it is refused, naming the part


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/migrate/archive-journal.ts (NEW)
- packages/platform/src/cli/commands/archive.ts (NEW)
- packages/platform/src/cli/holo.ts (MODIFY)
- packages/platform/src/web/share-state.ts (MODIFY)
- packages/platform/tests/integration/archive-journal/** (NEW)
- packages/platform/tests/unit/archive-collection.test.ts (NEW)

writeProhibited:
- packages/archive/ — The journal and the fence are AWJ-001, the door is AWJ-002. Tests may import its harness.
- packages/platform/src/cli/commands/clients.ts — AWJ-002 edits it at the same time.
- packages/platform/src/cli/commands/migrate.ts — The migration runner's part registers its own subcommands there.
- packages/platform/src/migrate/load/ — The loader and the Cloudflare client are used as they are.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Read packages/archive as data only; platform source may not import it.
- Use the pinned wrangler for a local archive and the existing Cloudflare client for a named one, as holo links does.
- Make every test change through real tools and commands; never insert a journal row.
- Pass the commit hooks and commit the work.

Ask First:
- Changing a verb, exit code, exported name or file in context.x-interface: the migration runner is planned on them.
- Letting any verb reach production.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/platform/src/migrate/archive-journal.ts (NEW): Window, pause, status, collection and the check on opening one
- packages/platform/src/cli/commands/archive.ts (NEW): The holo archive verbs and what they print
- packages/platform/src/cli/holo.ts (MODIFY): Hands off the archive group and lists it in the help
- packages/platform/src/web/share-state.ts (MODIFY): Only to share its target list and local query; its behaviour stays
- packages/platform/tests/integration/archive-journal/** (NEW): Real door writes, then pause, status and collect
- packages/platform/tests/unit/archive-collection.test.ts (NEW): Opening good and damaged collections

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/platform/src/web/share-state.ts [PRIMARY PATTERN]
   - Focus: How an operator command reads a named or local archive and keeps production out
2. packages/platform/src/cli/commands/links.ts
   - Focus: Flag parsing, exit codes and hiding tokens
3. packages/platform/src/migrate/bundle.ts
   - Focus: The row shapes and the part-and-manifest checks to reuse
4. packages/platform/src/migrate/load/cf-api.ts
   - Lines: 505-535, 762-947
   - Focus: rows() and r2Get() for a named archive
5. packages/archive/tests/harness/door-harness.ts
   - Lines: 290-420
   - Focus: A local archive with a running door for the tests

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- Writing anything into the old system, checking it afterwards, or changing which side serves (the migration runner).
- Printing the steps of the way back (the migration runner).
- The agent door's pause (mcp-planner).
- Using the commands on production (oc-switch-never-breaks-links).
- Discarding or marking an abandoned copy.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- All four classes and the file bytes are in the collection, or the command exits 1 naming the gap.
- A change the archive shows without a journal row is caught.
- status and collect issue only reads.
- Production cannot be a target.
- No token, key hash or credential is printed.

Should check:
- An interrupted or failed run leaves nothing at the output path.
- A second journal-start cannot drop a window unnoticed.
- Exported names, verbs, exit codes and file names match context.x-interface.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Use test-first development with real dependencies. Report one test_summary with summary, changed_files, tests (command, result, output) and risks. Obtain independent review of the exact commit. Product verification follows landing.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** AWJ-001 (the mutation_journal and archive_control tables it reads and the pause it sets)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "exclusive_resources": [
    "packages/archive local wrangler dev port 8791"
  ],
  "guardrails": {
    "write_allowed": [
      "packages/platform/src/migrate/archive-journal.ts (NEW)",
      "packages/platform/src/cli/commands/archive.ts (NEW)",
      "packages/platform/src/cli/holo.ts (MODIFY)",
      "packages/platform/src/web/share-state.ts (MODIFY)",
      "packages/platform/tests/integration/archive-journal/** (NEW)",
      "packages/platform/tests/unit/archive-collection.test.ts (NEW)"
    ],
    "write_prohibited": [
      "packages/archive/ (The journal and the fence are AWJ-001, the door is AWJ-002. Tests may import its harness.)",
      "packages/platform/src/cli/commands/clients.ts (AWJ-002 edits it at the same time.)",
      "packages/platform/src/cli/commands/migrate.ts (The migration runner's part registers its own subcommands there.)",
      "packages/platform/src/migrate/load/ (The loader and the Cloudflare client are used as they are.)"
    ]
  },
  "requirements": [
    {
      "description": "collect writes the holocron-way-back/v1 directory with every row of the window, the current documents, their sources, the window's figure rows and verified bytes, and the revoked keys.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "Missing or altered bytes, a missing subject, a gap in seq, or a change the archive shows without a journal row makes collect exit 1 naming the class, with no directory left at the output path.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "journal-start marks where the window begins and never silently abandons a window that has rows.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "collect refuses with exit 2 when no window is open or the archive is not paused.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    },
    {
      "description": "status and collect only read the archive; repeating collect on a paused archive gives the same rows and files.",
      "id": "AC-5",
      "type": "acceptance_criterion"
    },
    {
      "description": "Every verb refuses production and unknown archives, and no output or error shows a whole share token, a key hash or a credential.",
      "id": "AC-6",
      "type": "acceptance_criterion"
    },
    {
      "description": "openCollection checks the manifest and every part and refuses a directory that does not match.",
      "id": "AC-7",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/platform/src/cli/holo.ts",
    "packages/platform/src/web/share-state.ts"
  ],
  "task_id": "AWJ-003",
  "task_type": "FEATURE",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->
