================================================================================
TASK: AWB-004 - Rehearse the way back on a restored snapshot with real changes, and find each one on the old system
================================================================================

TASK_TYPE:  FEATURE
PRIORITY:   P0
POINTS:     8
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

> Proposed By: mastra-planner
> Sprint: oc-archive-way-back
> Effort: 3 (Changes made early at a real running door are only shown lost or kept at the end, after two systems and six steps.)
> Covers: UC-MIGR-04/AC-2

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

One command restores the old system as a copy, makes the six kinds of change through real product actions on the rehearsal archive, runs the printed way back and shows each change on the old system, which is named the truth again.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never insert a journal row, or make a change by SQL: use the door's tools and holo clients revoke.
- Never report a change as back until it was read from the old system.
- Never write to the snapshot itself, the live old system or a production archive.
- Never print or store the key's secret.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] A full rehearsal through bin/holo with a real local door prints one line per change and exits 0.
- [ ] Its steps equal the printed ones.
- [ ] A mismatched start is refused with nothing changed.
- [ ] A change made to go missing is named and the command exits 1.
- [ ] No working rehearsal key is left after a good run.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: After AWB-003 the way back can be printed and run. No one has made real changes and followed them there and back.

Gap: The operator needs one command that shows, change by change, that a return loses nothing.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: Every change made after the switch comes back [PRIMARY]
  GIVEN: a restored copy of the old system, and an archive holding the same documents behind a running door
  WHEN:  the operator runs the rehearsal
  THEN:  it makes a save, an update, a figure file, a withdrawal, a delivered research document and a key revocation, runs the way back, then reads each one from the old system, where the revoked key is refused as revoked, and prints a line for it; it ends naming the old system the truth and exits 0

AC-2: It follows the printed steps
  GIVEN: the printed way back and a finished rehearsal
  WHEN:  their steps are compared
  THEN:  the names and the order are the same, with the changes made between journal and pause

AC-3: The figure and the deliveries are accounted for
  GIVEN: a figure sent through research_deliver with no research run behind it, and a research document delivered with sources and a figure
  WHEN:  the rehearsal reports
  THEN:  both documents, the sources, and the figures under their committed identity with matching bytes are on the old system, and the delivery rows the calls created are listed as counted and not returned

AC-4: Everything else is left alone
  GIVEN: documents and shared links that existed before the split
  WHEN:  the rehearsal has finished
  THEN:  all but the two documents the operator named are unchanged on both sides, every other live link still finds its document on each side, and the snapshot it was restored from is unchanged

AC-5: It does not start from a mismatch
  GIVEN: an archive that holds a document the old side lacks, differs in a named document, is paused, abandoned or already has changes in its window, a document id that does not exist or is not shared, or no archive key for the pause check
  WHEN:  the operator starts the rehearsal
  THEN:  it exits 2 naming the reason before any key, change or window is made

AC-6: A change that is missing is named, and no key is left behind
  GIVEN: a rehearsal in which a change does not reach the old system, or one that fails partway
  WHEN:  it ends
  THEN:  it exits 1 naming the change or the step and does not call the rehearsal good; the key it issued no longer works or is named with the command that revokes it, and its secret is in no output or file


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/migrate/way-back/rehearse-way-back.ts (NEW)
- packages/platform/src/cli/commands/migrate.ts (MODIFY)
- packages/platform/tests/integration/way-back/harness.ts (MODIFY)
- packages/platform/tests/integration/way-back/rehearsal.test.ts (NEW)

writeProhibited:
- packages/platform/src/migrate/way-back/steps.ts — The rehearsal runs the printed steps; it does not change them.
- packages/platform/src/migrate/way-back/old-door.ts — AWB-003's; start the old door with it.
- packages/platform/src/cli/commands/clients.ts — Issue and revoke are used as they are.
- packages/platform/src/migrate/load/ — Loading the archive is a separate, finished command.
- packages/archive/ — store_document gains no figure upload. Tests may import its harness.
- packages/platform/src/way-back/ — The landed pause, revoked keys and in-force check. Import them; build no second copy.
- packages/platform/tests/integration/way-back/old-system/ — Landed tests and helpers. Import them, do not change them.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Make each change as an MCP client of the archive door, under one key named for the run.
- Revoke that key as the last change before the pause, since a paused archive refuses a revocation.
- Read results through the old system's own running door and reads, not from what reconcile reported.
- Pass the commit hooks and commit the work.

Ask First:
- Choosing a document to update or withdraw without the operator naming it.
- Leaving out one of the six kinds of change for any reason.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/platform/src/migrate/way-back/rehearse-way-back.ts (NEW): Start checks, the six changes, the run and the read-back
- packages/platform/src/cli/commands/migrate.ts (MODIFY): Registers rehearse-way-back
- packages/platform/tests/integration/way-back/harness.ts (MODIFY): The start states the rehearsal accepts and refuses, and the archive key for the pause check
- packages/platform/tests/integration/way-back/rehearsal.test.ts (NEW): A full rehearsal, bad starts and a missing change

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/platform/src/migrate/known-answers.ts [PRIMARY PATTERN]
   - Lines: 670-745, 1115-1175
   - Focus: Calling an archive's door as an MCP client from the runner, and doorUrl
2. packages/archive/src/door/tools/deliver.ts
   - Lines: 110-165
   - Focus: What research_deliver takes, commits and answers
3. packages/platform/src/http/middleware/scoped-key.ts
   - Lines: 61-195
   - Focus: Which key opens which path on the old door, and where a revoked key is refused
4. packages/platform/src/http/article.ts
   - Lines: 30-75
   - Focus: The old system's own public reads for a link and its figure
5. packages/platform/tests/integration/way-back/old-system/collection.ts
   - Focus: Issuing and revoking keys and calling a local archive's door, all by real commands

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- Sampling a shared link through the reader during the rehearsal (AWR-002).
- A research run, its request or its finished state.
- Loading or resetting the rehearsal archive.
- Abandoning a move (AWB-002).

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- All six changes are made by real product actions, with no journal row inserted.
- Each came-back line rests on a read from the old system, and the revocation on its door's KEY_REVOKED or refused answer.
- The steps are AWB-003's list, unchanged.
- The snapshot, live old system and production are never written.
- A bad start changes nothing.

Should check:
- The key is closed or named when the run fails before the revocation.
- Other live links resolve on both sides afterwards.
- The delivery rows are counted in the report.
- The secret is absent from output, the transcript and process arguments.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Use test-first development with real dependencies. Report one test_summary with summary, changed_files, tests (command, result, output) and risks. Obtain independent review of the exact commit. Product verification follows landing.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** AWB-003 (the step list, its runner, the old door it starts on the copy, and the test harness with an archive key), AWJ-002 (holo clients revoke being refused with its own message while paused, which fixes when the run's key must be revoked)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "exclusive_resources": [
    "packages/archive local wrangler dev port 8791"
  ],
  "guardrails": {
    "write_allowed": [
      "packages/platform/src/migrate/way-back/rehearse-way-back.ts (NEW)",
      "packages/platform/src/cli/commands/migrate.ts (MODIFY)",
      "packages/platform/tests/integration/way-back/harness.ts (MODIFY)",
      "packages/platform/tests/integration/way-back/rehearsal.test.ts (NEW)"
    ],
    "write_prohibited": [
      "packages/platform/src/migrate/way-back/steps.ts (The rehearsal runs the printed steps; it does not change them.)",
      "packages/platform/src/migrate/way-back/old-door.ts (AWB-003's; start the old door with it.)",
      "packages/platform/src/cli/commands/clients.ts (Issue and revoke are used as they are.)",
      "packages/platform/src/migrate/load/ (Loading the archive is a separate, finished command.)",
      "packages/archive/ (store_document gains no figure upload. Tests may import its harness.)",
      "packages/platform/src/way-back/ (The landed pause, revoked keys and in-force check. Import them; build no second copy.)",
      "packages/platform/tests/integration/way-back/old-system/ (Landed tests and helpers. Import them, do not change them.)"
    ]
  },
  "requirements": [
    {
      "description": "The rehearsal makes all six kinds of change through the door and holo clients revoke, and reads each back from the old system.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "The rehearsal runs the steps of AWB-003's list, in its order, with none of its own.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "Figures travel only through research_deliver, come back with the same bytes, and the delivery rows are reported, not reconciled.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "Only the two named documents and the rehearsal's own documents change; other links and the snapshot stay as they were.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    },
    {
      "description": "A start state that would make the result unclear is refused before anything changes.",
      "id": "AC-5",
      "type": "acceptance_criterion"
    },
    {
      "description": "The rehearsal never reports a change it did not read back, and it closes or names its key on every path.",
      "id": "AC-6",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/platform/src/cli/commands/migrate.ts",
    "packages/platform/tests/integration/way-back/harness.ts"
  ],
  "task_id": "AWB-004",
  "task_type": "FEATURE",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->

## Handoff

```json
{
  "commit_sha": "2387551621bfeb5aa062dd575a2f5dad15852f4e",
  "task": "AWB-004",
  "test_summary": {
    "changed_files": [
      "packages/platform/src/migrate/way-back/rehearse-way-back.ts",
      "packages/platform/tests/integration/way-back/rehearsal.test.ts"
    ],
    "risks": [
      "In JSON mode the recovery command goes to stderr before key issuance. After issuance a failure verdict is the last line of stderr. If the owner is killed or revocation is blocked, the named key may still need manual revocation.",
      "Snapshot cleanup covers CLI and process-group termination. A direct SIGKILL to the detached owner itself while PostgreSQL is running cannot execute its exit hook.",
      "The delivery count and identity checks are integration assertions. Negative read-back tests vary expectations against a real restored copy without editing database rows.",
      "Verification used only disposable local services. Remote product verification and independent re-review remain with the sprint driver. No merge, push or deployment was performed."
    ],
    "summary": "Fixed AWB-004 F1 and F2. The CLI confirms it printed the revoke command before issuing a key. A detached owner watches for EOF, tries to revoke an active key and shuts down its private PostgreSQL server. If the owner dies, the CLI exits 1 with the interrupted step and recovery command. For F3 and F4, tests check the collection’s two delivery IDs and count and challenge the real restored door with mismatched expectations. RED on 8dfbb776f with PLATFORM_IT=1 TMPDIR=/tmp pnpm exec vitest run --project integration --no-file-parallelism packages/platform/tests/integration/way-back/rehearsal.test.ts --reporter=verbose -t 'F1 AC-6|F2 snapshot' failed all seven new cases. Three interruptions left an active unnamed key, inner SIGKILL returned 4, and four snapshot interruptions left PostgreSQL running after ten seconds. The full repaired suite passed. Only the runner and its rehearsal test changed in this round.",
    "tests": [
      {
        "command": "PLATFORM_IT=1 TMPDIR=/tmp pnpm exec vitest run --project integration --no-file-parallelism packages/platform/tests/integration/way-back/rehearsal.test.ts --reporter=verbose",
        "output": "15 passed in 388.01s on disposable PostgreSQL 18.6 and Wrangler port 8791. All four interrupted snapshots stopped and could be reopened by roll-back.",
        "result": "pass"
      },
      {
        "command": "PLATFORM_IT=1 TMPDIR=/tmp pnpm exec vitest run --project integration --no-file-parallelism packages/platform/tests/integration/way-back/{way-back,reconcile}.test.ts",
        "output": "47 passed in 764.03s across both rollback and reconciliation suites.",
        "result": "pass"
      },
      {
        "command": "TMPDIR=\"$(realpath /tmp)\" pnpm test:unit",
        "output": "821 passed, 31 skipped. 116 files passed, 5 skipped.",
        "result": "pass"
      },
      {
        "command": "pnpm typecheck && pnpm -C packages/platform typecheck",
        "output": "Both exited 0.",
        "result": "pass"
      },
      {
        "command": "pnpm exec tsgo --ignoreConfig --noEmit --strict --skipLibCheck --module Preserve --target ESNext --moduleResolution bundler --allowImportingTsExtensions --allowJs --noUncheckedIndexedAccess --types bun,node packages/platform/tests/integration/way-back/rehearsal.test.ts packages/platform/src/queue/types-ambient.d.ts",
        "output": "Exit 0.",
        "result": "pass"
      },
      {
        "command": "pnpm exec biome check --error-on-warnings packages/platform/src/cli/commands/migrate.ts packages/platform/src/migrate/way-back/rehearse-way-back.ts packages/platform/tests/integration/way-back/harness.ts packages/platform/tests/integration/way-back/rehearsal.test.ts",
        "output": "4 files checked, no fixes or warnings.",
        "result": "pass"
      },
      {
        "command": "pnpm fallow:boundaries",
        "output": "Exit 0. No boundary violations. Fallow skipped three pre-existing package entry points outside its root.",
        "result": "pass"
      },
      {
        "command": "pnpm run lint (clean git archive export of 238755162 with local node_modules linked)",
        "output": "Exit 0. Checked 1889 files, 737 warnings and 224 informational diagnostics, matching the reviewed commit.",
        "result": "pass"
      },
      {
        "command": "git diff --check 8dfbb776f4c78b4433097ab89d7d0036fe3d57e6 HEAD && git diff --check b74e979a3ee76a2248fc0257bb21d227cfc889ce HEAD && git status --porcelain && git rev-parse HEAD",
        "output": "Clean tree at 2387551621bfeb5aa062dd575a2f5dad15852f4e. Normal commit hooks passed.",
        "result": "pass"
      }
    ]
  }
}
```
