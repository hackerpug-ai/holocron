================================================================================
TASK: AWB-002 - Abandon the move partway, with the old system whole and the partial copy marked
================================================================================

TASK_TYPE:  FEATURE
PRIORITY:   P0
POINTS:     5
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

> Proposed By: mastra-planner
> Sprint: oc-archive-way-back
> Effort: 3 (Its answer tells the operator the new copy may be thrown away, so a wrong one loses whatever only the archive holds.)
> Covers: UC-MIGR-04/AC-2

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

Partway through the move the operator runs one command that proves the old system still has every document and file, marks the partial copy as abandoned and closed to writes, and keeps the move from going on by accident.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never write to the old side.
- Never call a copy safe to discard while it holds a document or change the copy stages did not put there, or while the old side is not whole.
- Never delete anything in the archive; marking and pausing are the only changes.
- Never accept the production archive as a target.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] A half-copied local archive is abandoned through bin/holo and its door stores no write.
- [ ] A repeat, a continued rehearsal, an archive with its own changes and an old side with a gap each give their own answer.
- [ ] An archive changed with no journal window open is refused too.
- [ ] The mark clears only on an empty copy.
- [ ] The old side is unchanged, row for row and file for file.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: holo migrate rehearse runs the copy stages and records each one in <snapshot>/rehearsal/<env>.json. There is no way to stop a move on purpose. A half-filled archive looks like any other, and a rerun simply carries on.

Gap: The operator cannot say the move is off, be shown that nothing was lost, and leave a copy nobody can mistake for the truth.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: Abandoning partway loses nothing [PRIMARY]
  GIVEN: a move stopped partway: some copy stages done, some not, and an archive holding only part of the documents
  WHEN:  the operator abandons it
  THEN:  the command prints that the old system is the truth, how many documents and files it checked there and that all are present, and that the partial copy is abandoned with what it held; it exits 0, and a write at the archive's door is refused and stores nothing while reads answer

AC-2: The abandoned move stays stopped
  GIVEN: an abandoned move
  WHEN:  the operator abandons it again, then tries to continue the rehearsal copy
  THEN:  the second abandon says since when it is abandoned and changes nothing; the rehearsal is refused before any stage runs, naming the mark and how to start over

AC-3: A copy with its own changes is not thrown away
  GIVEN: an archive that holds something the copy stages did not put there: a change in an open journal window, or, with no window open, a document the copied bundle lacks or one whose title, text or share state differs from it
  WHEN:  the operator abandons the move
  THEN:  the command exits 2, counts what only the archive holds, points to the way back, and leaves the archive unmarked and as open as it was

AC-4: An old system that is not whole is reported
  GIVEN: an old side missing a document or a file, or with altered bytes
  WHEN:  the operator abandons the move
  THEN:  the command exits 1 naming what is missing, and the partial copy is neither marked nor called safe to discard

AC-5: Starting over is deliberate
  GIVEN: an abandoned copy
  WHEN:  the operator clears the mark, once while the copy still holds documents and once after it was emptied
  THEN:  the first is refused and says how to empty that archive; the second removes the mark and the old stage record and opens the archive again

AC-6: The old system is only read, and production stays out of reach
  GIVEN: the operator's terminal
  WHEN:  he abandons a move, or names production or an unknown archive
  THEN:  the old side's rows and files are the same before and after; the bad targets are refused before any request


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/migrate/way-back/abandon.ts (NEW)
- packages/platform/src/migrate/rehearse.ts (MODIFY)
- packages/platform/src/cli/commands/migrate.ts (MODIFY)
- packages/platform/tests/integration/way-back/abandon.test.ts (NEW)

writeProhibited:
- packages/platform/src/migrate/load/ — The existing reset empties the rehearsal archive; it stays as it is.
- packages/platform/tests/integration/way-back/harness.ts — AWB-001 owns it and may be running at the same time.
- packages/archive/ — The archive is another part. Tests may import its harness.
- packages/platform/src/migrate/archive-journal.ts — Landed. Call readArchiveStatus, pauseArchive and resumeArchive.
- packages/platform/src/way-back/ — The old system's pause and in-force check. Abandoning needs neither.
- packages/platform/tests/integration/way-back/old-system/ — Landed tests and helpers. Import them, do not change them.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Open the old side with openSource, which is read-only.
- Write the mark as the stage record is written: a temporary file, then a rename.
- Let a run that was stopped partway finish when it is run again.
- Pass the commit hooks and commit the work.

Ask First:
- Emptying the archive from this command.
- Changing the stage record's format.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/platform/src/migrate/way-back/abandon.ts (NEW): The checks, the mark and clearing it
- packages/platform/src/migrate/rehearse.ts (MODIFY): Refuses an abandoned copy before any stage
- packages/platform/src/cli/commands/migrate.ts (MODIFY): Registers abandon, and keeps the usage lines true now that a subcommand can pause an archive
- packages/platform/tests/integration/way-back/abandon.test.ts (NEW): A real partial copy abandoned, continued, cleared and refused

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/platform/src/migrate/stages.ts [PRIMARY PATTERN]
   - Focus: The stage record under <snapshot>/rehearsal/ and how it is written
2. packages/platform/src/migrate/rehearse.ts
   - Focus: Where a refusal belongs so no stage runs
3. packages/platform/src/cli/commands/migrate.ts
   - Lines: 320-400, 1335-1407
   - Focus: The subcommand table, exit codes, --json, and the usage lines that say what the group writes
4. packages/platform/src/migrate/blobs.ts
   - Lines: 396-480
   - Focus: checkBlobs finds and hashes every file of an old side
5. packages/platform/src/web/share-state.ts
   - Lines: 62-168
   - Focus: --env or --local with production refused, and localRows for reading a local archive

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- The way back after a switch (AWB-003).
- Emptying a remote archive: holo migrate reset already does it.
- Sampling a shared link through the reader while this runs (AWR-002).

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- Nothing is written to the old side.
- An archive with changes of its own, inside a window or without one, cannot be abandoned.
- A missing document or file prevents the all-clear and the mark.
- An abandoned copy cannot be continued without clearing it.
- Production cannot be a target.

Should check:
- A run stopped between the pause and the mark finishes when repeated.
- The refusal also holds for a caller that passes its own stages.
- An unreachable archive leaves no mark.
- A write that lands just before the pause is still found.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Use test-first development with real dependencies. Report one test_summary with summary, changed_files, tests (command, result, output) and risks. Obtain independent review of the exact commit. Product verification follows landing.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** AWM-001 (Postgres 18 with pgvector on the build machine, which these tests start)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "exclusive_resources": [
    "packages/archive local wrangler dev port 8791"
  ],
  "guardrails": {
    "write_allowed": [
      "packages/platform/src/migrate/way-back/abandon.ts (NEW)",
      "packages/platform/src/migrate/rehearse.ts (MODIFY)",
      "packages/platform/src/cli/commands/migrate.ts (MODIFY)",
      "packages/platform/tests/integration/way-back/abandon.test.ts (NEW)"
    ],
    "write_prohibited": [
      "packages/platform/src/migrate/load/ (The existing reset empties the rehearsal archive; it stays as it is.)",
      "packages/platform/tests/integration/way-back/harness.ts (AWB-001 owns it and may be running at the same time.)",
      "packages/archive/ (The archive is another part. Tests may import its harness.)",
      "packages/platform/src/migrate/archive-journal.ts (Landed. Call readArchiveStatus, pauseArchive and resumeArchive.)",
      "packages/platform/src/way-back/ (The old system's pause and in-force check. Abandoning needs neither.)",
      "packages/platform/tests/integration/way-back/old-system/ (Landed tests and helpers. Import them, do not change them.)"
    ]
  },
  "requirements": [
    {
      "description": "abandon confirms every document and file of the snapshot on the old side, marks the partial copy and pauses it.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "An abandoned move cannot be continued or marked twice, and says why.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "abandon refuses while the archive holds journaled changes in its window, or documents that differ from the bundle the copy stages loaded, and leaves the archive as it found it.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "abandon gives no all-clear unless every document and file the snapshot counted is there.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    },
    {
      "description": "The mark clears only when the abandoned copy is empty.",
      "id": "AC-5",
      "type": "acceptance_criterion"
    },
    {
      "description": "abandon opens the old side read-only and refuses production and unknown archives.",
      "id": "AC-6",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/platform/src/migrate/rehearse.ts",
    "packages/platform/src/cli/commands/migrate.ts"
  ],
  "task_id": "AWB-002",
  "task_type": "FEATURE",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->

## Handoff

```json
{
  "commit_sha": "fe6358233fbf9bdc16ffc9bae4f77c7edbf48010",
  "task": "AWB-002",
  "test_summary": {
    "changed_files": [
      "packages/platform/src/cli/commands/migrate.ts",
      "packages/platform/src/migrate/rehearse.ts",
      "packages/platform/src/migrate/way-back/abandon.ts",
      "packages/platform/tests/integration/way-back/abandon.test.ts"
    ],
    "risks": [
      "The additional pnpm test:lanes check exited 1 on both clean exports. It counted 417 integration files on c29ac24aa and 418 on the candidate against a ceiling of 400. The guard is outside the approved scope.",
      "The sprint specialist hook blocked direct reviewer dispatch. Independent review of this SHA remains with the sprint driver. No mounted Ship Commander check was available.",
      "Run terms allowed local fixtures only. Remote archives and the operator snapshot remain unverified. No merge, push or deployment."
    ],
    "summary": "Implemented AWB-002 AC-1 through AC-6. The CLI checks the old system read-only, verifies file bytes, pauses the archive, checks the journal window and compares every archived document with the bundle before atomically marking the copy. Rehearsal stops before any stage. Clearing requires all five content tables to be empty. All seven original tests failed before registration. Later tests exposed a missing rehearsal guard, incorrect handling of a missing blob directory and duplicate JSON on a failed resume. These cases now pass. Five commits passed normal hooks. The worktree is clean.",
    "tests": [
      {
        "command": "PLATFORM_IT=1 pnpm test:integration --no-file-parallelism packages/platform/tests/integration/way-back/abandon.test.ts packages/platform/tests/integration/archive-journal/",
        "output": "14 passed in 3 files, including 9 abandonment tests on disposable PostgreSQL 18 and local Wrangler D1 with the real archive door.",
        "result": "pass"
      },
      {
        "command": "PLATFORM_IT=1 pnpm test:integration --no-file-parallelism packages/platform/tests/integration/way-back/old-system/",
        "output": "30 passed in 7 files on a disposable PostgreSQL cluster. The suite logged a selectPublicArticle database diagnostic.",
        "result": "pass"
      },
      {
        "command": "PLATFORM_IT=1 TMPDIR=/tmp pnpm test:integration --no-file-parallelism packages/platform/tests/integration/migrate/copy-contract.test.ts packages/platform/tests/integration/migrate/snapshot-public-schema.test.ts -t 'MOVE-COPY-STAGE-RESUME|MOVE-SNAPSHOT-PUBLIC-SCHEMA'",
        "output": "2 passed. The filter excluded the live preview test.",
        "result": "pass"
      },
      {
        "command": "TMPDIR=\"$(realpath \"$TMPDIR\")\" pnpm test:unit",
        "output": "820 passed, 31 skipped, 0 failed.",
        "result": "pass"
      },
      {
        "command": "pnpm typecheck && pnpm -C packages/platform typecheck && pnpm fallow:boundaries",
        "output": "Exit 0. Fallow 3.20.0 found no issues and skipped three parent-relative web entry points.",
        "result": "pass"
      },
      {
        "command": "pnpm exec tsgo --ignoreConfig --noEmit --strict --skipLibCheck --module Preserve --target ESNext --moduleResolution bundler --allowImportingTsExtensions --allowJs --noUncheckedIndexedAccess --types bun,node packages/platform/tests/integration/way-back/abandon.test.ts",
        "output": "Exit 0.",
        "result": "pass"
      },
      {
        "command": "pnpm run lint on clean git archive exports of c29ac24aa and HEAD",
        "output": "Both exited 0 with 737 warnings and 224 infos. Candidate checked 1,877 files.",
        "result": "pass"
      },
      {
        "command": "pnpm biome check --error-on-warnings $(git diff --name-only c29ac24aa HEAD) && git diff --check c29ac24aa HEAD",
        "output": "Four files clean. Exit 0.",
        "result": "pass"
      }
    ]
  }
}
```
