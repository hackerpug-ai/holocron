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

## Handoff

```json
{
  "commit_sha": "bba3132e205f4aa6474993df82861aeb1a3af39a",
  "task": "AWJ-003",
  "test_summary": {
    "changed_files": [
      "packages/platform/src/cli/commands/archive.ts",
      "packages/platform/src/cli/holo.ts",
      "packages/platform/src/migrate/archive-journal.ts",
      "packages/platform/src/web/share-state.ts",
      "packages/platform/tests/integration/archive-journal/collect.test.ts",
      "packages/platform/tests/integration/archive-journal/controls.test.ts",
      "packages/platform/tests/unit/archive-collection.test.ts"
    ],
    "risks": [
      "pnpm test:lanes exited 1 on both commits. Clean git archive of base 1754717d44b3f05ec66edee9336136e8288bc784 reported “FAIL integration   412 files (expected 250-400)”. Candidate bba3132e205f4aa6474993df82861aeb1a3af39a reported “FAIL integration   414 files (expected 250-400)”. The same ceiling was already exceeded. The two new integration files account for the increase. The guard is outside scope.",
      "Verified locally only. No live, external provider or remote Cloudflare tests ran. No deployment, push or merge. Independent review and hosted verification remain with the sprint driver.",
      "The operations guides and mounted check tool were unavailable. Used the recorded OPS-02/07/09/10/13/20 rules and ran project checks directly. The reader treats a null withdrawal as having no link. A separate Bun check on a copy of the CLI export preserved that row and rejected a null live share.",
      "A forced kill can leave a private staging directory beside the destination. The interrupted run left no partial output at the requested path. New saves lacking all sources are detected, but the journal has no source count to prove partial loss among multiple sources.",
      "Initial type checks flagged an unchecked bucket lookup and a narrowly inferred test array. Both were fixed. A temporary Git index lock interrupted one commit. The retry passed all hooks after the lock cleared."
    ],
    "summary": "Implemented journal-start, pause, resume, status and collect through bin/holo and the migration runner API. Only control commands write to archive_control. Collection pages by sequence, reads documents and files individually, checks for changes missing from the full journal, and verifies counts, sequence and bytes before renaming a private directory. The export includes all four classes, sources, original revoked key hashes and a separate count of unreconciled deliveries. openCollection verifies the manifest and parts and exposes typed async rows. Initial tests found missing commands and reader, echoed arguments and incorrect refusal behavior. The 101-event test then exposed a missing source that went unreported. All now pass.",
    "tests": [
      {
        "command": "pnpm exec vitest run --project integration --no-file-parallelism packages/platform/tests/integration/archive-journal --reporter=verbose",
        "output": "5 passed across 2 files in 472.67s on local Wrangler D1 and R2. Covered AC-1 through AC-7, including 101 events, gaps, missing and altered files, interruption, repeat pause and resume, and unchanged archive data after two collections.",
        "result": "pass"
      },
      {
        "command": "HTTPS_PROXY=http://127.0.0.1:9 https_proxy=http://127.0.0.1:9 NO_PROXY=127.0.0.1,localhost,::1 pnpm exec vitest run --project integration --no-file-parallelism packages/platform/tests/integration/links/list.test.ts packages/platform/tests/integration/links/check.test.ts --reporter=verbose",
        "output": "32 passed across both unchanged links suites. The synthetic credential failure used a dead local HTTPS proxy.",
        "result": "pass"
      },
      {
        "command": "pnpm exec vitest run --project unit packages/platform/tests/unit/archive-collection.test.ts",
        "output": "1 passed, covering empty, incomplete, inconsistent and symlinked collections.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 exec vitest run --project unit --reporter=json --outputFile=node_modules/.cache/ship-commander/unit.json",
        "output": "820 passed, 31 pending, 0 failed.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run typecheck",
        "output": "Exit 0.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/platform run typecheck",
        "output": "Exit 0.",
        "result": "pass"
      },
      {
        "command": "pnpm exec tsgo --ignoreConfig --noEmit --strict --skipLibCheck --noUncheckedIndexedAccess --allowJs --allowImportingTsExtensions --module preserve --target esnext packages/platform/tests/integration/archive-journal/*.test.ts packages/platform/tests/unit/archive-collection.test.ts",
        "output": "Exit 0.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run fallow:boundaries",
        "output": "No boundary violations.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run lint",
        "output": "1,856 files checked, 739 warnings and 224 infos. Exit 0.",
        "result": "pass"
      },
      {
        "command": "pnpm biome check $(git diff --name-only 1754717d4 HEAD)",
        "output": "7 files checked. No fixes applied.",
        "result": "pass"
      },
      {
        "command": "git diff --check 1754717d44b3f05ec66edee9336136e8288bc784 HEAD",
        "output": "Exit 0.",
        "result": "pass"
      }
    ]
  }
}
```
