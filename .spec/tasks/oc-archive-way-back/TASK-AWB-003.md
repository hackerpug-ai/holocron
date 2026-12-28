================================================================================
TASK: AWB-003 - Print the way back before the switch, and run exactly those steps with the serving side changed last
================================================================================

TASK_TYPE:  FEATURE
PRIORITY:   P0
POINTS:     8
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

> Proposed By: mastra-planner
> Sprint: oc-archive-way-back
> Effort: 3 (One wrong order or a missed pause leaves two sides taking writes, or names the old system the truth before it has everything.)
> Covers: UC-MIGR-04/AC-1, UC-MIGR-04/AC-2

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

The operator reads the numbered way back without touching either system, and one command runs those same steps, leaving the archive the truth until the old system has been reconciled and checked.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never change the serving side before reconcile, the comparison and verifyInForce's in_force have all passed in that run.
- Never leave both sides taking writes, and never open the archive after the old system is named the truth.
- Never collect while a door still accepts writes.
- Never keep the printed steps apart from the steps that run.
- Never accept production or a live old system as a target.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] The printed way back works with no environment and no network.
- [ ] A full run through bin/holo on a local archive and a copy ends with the old system the truth.
- [ ] A failure at each step before the last leaves the archive the truth and the doors as they were.
- [ ] An open door stops the run by name.
- [ ] A run killed after each step finishes on the next try.
- [ ] No old-system server started by the command is left running after success, failure or a kill.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: Landed code can pause both sides, collect the archive's journal, and check each withdrawal and revocation at the old door. AWB-001 adds the restored copy, reconcile, the comparison and the record of the serving side. Nothing joins them, prints them or decides which side serves.

Gap: The operator has nothing to read before the switch and no single command that returns safely.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: The way back is readable before the switch [PRIMARY]
  GIVEN: a terminal with no credentials, no snapshot and neither system reachable
  WHEN:  the operator runs the command that prints the way back
  THEN:  it exits 0 and lists the six steps in order with what each does, what comes back, what does not, what happens when a step fails and the command that runs it; it opens no connection and writes no file

AC-2: The run is what was printed
  GIVEN: a copy of the old system, and a local archive named the truth whose window holds a change of every class
  WHEN:  the operator runs the way back
  THEN:  the steps run under the printed names in the printed order, every withdrawal and revoked key is named as verified at the old system's own running door, and the last line names the old system the truth; the old system's door takes writes again, and the archive still refuses them and still answers reads

AC-3: A failure leaves the archive serving
  GIVEN: a run in which collecting, reconciling or verifying fails, including a withdrawal or revocation that is not in force or could not be checked
  WHEN:  the step fails
  THEN:  the command exits 1 naming the step and the reason, the archive is still named the truth, and both doors are as open as before the run; a door that could not be reopened is named with the command that opens it

AC-4: Nothing is collected past an open door
  GIVEN: a run in which one of the two doors still accepts a write after the pause
  WHEN:  the pause step checks them
  THEN:  the run stops before collecting and names that door; with both closed, a write at each gets the moving message and a read at each gets its answer

AC-5: A stopped run can be finished
  GIVEN: a run killed after any step, or one that already finished
  WHEN:  the operator runs it again
  THEN:  the first completes with nothing doubled or missing, and the second says the old system is already the truth for that window and changes nothing

AC-6: It cannot reach a live system or leak
  GIVEN: a request that names production, an unknown archive or an old system that is not a restored copy, or that brings no archive key that may write
  WHEN:  the operator runs the way back
  THEN:  it exits 2 before any pause, and no output or record holds a whole share token, a key, a key hash or a password


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/migrate/way-back/steps.ts (NEW)
- packages/platform/src/migrate/way-back/run.ts (NEW)
- packages/platform/src/migrate/way-back/old-door.ts (NEW)
- packages/platform/src/cli/commands/migrate.ts (MODIFY)
- packages/platform/tests/integration/way-back/harness.ts (MODIFY)
- packages/platform/tests/integration/way-back/way-back.test.ts (NEW)
- packages/platform/tests/unit/way-back-steps.test.ts (NEW)

writeProhibited:
- packages/platform/src/cutover/ — That is the finished Convex cutover, not this move.
- packages/archive/ — The archive door is another part. Tests may import its harness.
- packages/platform/src/migrate/archive-journal.ts — Landed. Used as it is.
- packages/platform/src/db/migrations/ — 0053 is landed, 0054 is AWM-001's and 0055 is AWB-001's.
- packages/platform/src/mcp/ — The old door's refusal is landed; run the door as it is.
- packages/platform/src/http/ — The old door's app and key gate are landed; run them as they are.
- packages/platform/src/way-back/ — The landed pause, revoked keys and in-force check. Import them; build no second copy.
- packages/platform/tests/integration/way-back/old-system/ — Landed tests and helpers. Import them, do not change them.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Print each step's line only after its effect was read back.
- Keep one name and one sentence per step, used by the printed list, the run and the record.
- Print the exact message the doors give, taken from their own answer.
- Pass the commit hooks and commit the work.

Ask First:
- Counting a withdrawal or revocation as in force on anything but verifyInForce's verdict.
- Adding, removing, renaming or reordering a step.
- Letting the command reach production.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/platform/src/migrate/way-back/steps.ts (NEW): The one list of steps, with what is kept and not kept
- packages/platform/src/migrate/way-back/run.ts (NEW): Runs the steps, reopens the doors on failure and records the run
- packages/platform/src/migrate/way-back/old-door.ts (NEW): Runs the old system's own door on the copy, on loopback, for as long as the command needs it
- packages/platform/src/cli/commands/migrate.ts (MODIFY): Registers way-back and roll-back, and keeps the usage lines true about what the group writes
- packages/platform/tests/integration/way-back/harness.ts (MODIFY): An archive named the truth, with an open window and a key that may write
- packages/platform/tests/integration/way-back/way-back.test.ts (NEW): Full, failed, open-door, killed and repeated runs
- packages/platform/tests/unit/way-back-steps.test.ts (NEW): The printed list and the run come from the same steps

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/platform/src/migrate/stages.ts [PRIMARY PATTERN]
   - Focus: One ordered list of steps with a record written by rename
2. packages/platform/src/cli/commands/migrate.ts
   - Lines: 320-400, 1335-1407
   - Focus: The subcommand table, exit codes, --json and the usage lines
3. packages/platform/tests/integration/way-back/old-system/service.ts
   - Focus: A working old door in a child process: the short environment it needs, serve.ts beside it, and how a paused write answers
4. packages/platform/src/way-back/verify-in-force.ts
   - Lines: 205-264
   - Focus: What verifyInForce takes and its three verdicts
5. .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md
   - Focus: The order of a return and who serves until it succeeds

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- Making the changes that are carried back (AWB-004).
- Using the command on the real switch or its rollback window (oc-switch-never-breaks-links).
- Moving readers or DNS: the serving side here is the recorded truth and which door takes writes.
- Research runs, requests and chats.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- The printed list and the run read the same steps.
- No path sets the old system as the truth before reconcile, the comparison and an in_force verdict.
- Each earlier failure leaves the archive the truth and the doors as they were.
- Both running doors are confirmed closed by their own answer, through the landed pause and no second one.
- Printing opens no connection.

Should check:
- A kill between naming the old system and opening its door is finished by the next run.
- The archive stays paused after success.
- The printed text says plainly what does not come back.
- No token, key, key hash or password is in the transcript or in process arguments.
- The old door's child process writes no table of its own to the copy and never outlives the command.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Use test-first development with real dependencies. Report one test_summary with summary, changed_files, tests (command, result, output) and risks. Obtain independent review of the exact commit. Product verification follows landing.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** AWB-001 (restored copies, reconcile, the comparison, the serving-side record and the test harness), AWB-002 (the same subcommand table and usage lines in migrate.ts, edited after abandon is registered), AWJ-002 (the archive door's ARCHIVE_READ_ONLY moving refusal that the pause step confirms)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "exclusive_resources": [
    "packages/archive local wrangler dev port 8791"
  ],
  "guardrails": {
    "write_allowed": [
      "packages/platform/src/migrate/way-back/steps.ts (NEW)",
      "packages/platform/src/migrate/way-back/run.ts (NEW)",
      "packages/platform/src/migrate/way-back/old-door.ts (NEW)",
      "packages/platform/src/cli/commands/migrate.ts (MODIFY)",
      "packages/platform/tests/integration/way-back/harness.ts (MODIFY)",
      "packages/platform/tests/integration/way-back/way-back.test.ts (NEW)",
      "packages/platform/tests/unit/way-back-steps.test.ts (NEW)"
    ],
    "write_prohibited": [
      "packages/platform/src/cutover/ (That is the finished Convex cutover, not this move.)",
      "packages/archive/ (The archive door is another part. Tests may import its harness.)",
      "packages/platform/src/migrate/archive-journal.ts (Landed. Used as it is.)",
      "packages/platform/src/db/migrations/ (0053 is landed, 0054 is AWM-001's and 0055 is AWB-001's.)",
      "packages/platform/src/mcp/ (The old door's refusal is landed; run the door as it is.)",
      "packages/platform/src/http/ (The old door's app and key gate are landed; run them as they are.)",
      "packages/platform/src/way-back/ (The landed pause, revoked keys and in-force check. Import them; build no second copy.)",
      "packages/platform/tests/integration/way-back/old-system/ (Landed tests and helpers. Import them, do not change them.)"
    ]
  },
  "requirements": [
    {
      "description": "The printed way back names every step, what is kept, what is not and what a failure leaves, and touches neither side.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "Printing and running use one list of steps, and a finished run leaves only the old system open for writes.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "The serving side changes only after reconcile, the comparison and an in_force verdict, and any earlier failure returns both doors to where they were.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "The pause is confirmed at both doors by their own answer before the journal is collected.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    },
    {
      "description": "Rerunning after an interruption completes the way back; rerunning a finished one changes nothing.",
      "id": "AC-5",
      "type": "acceptance_criterion"
    },
    {
      "description": "Only a named non-production or local archive with a usable key, and a restored copy, are accepted, and no secret is printed.",
      "id": "AC-6",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/platform/src/cli/commands/migrate.ts",
    "packages/platform/tests/integration/way-back/harness.ts"
  ],
  "task_id": "AWB-003",
  "task_type": "FEATURE",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->

## Handoff

```json
{
  "commit_sha": "049a2380163ea187b92b6a3e29ba96266386add0",
  "task": "AWB-003",
  "test_summary": {
    "changed_files": [
      "packages/platform/src/cli/commands/migrate.ts",
      "packages/platform/src/migrate/way-back/old-door.ts",
      "packages/platform/src/migrate/way-back/run.ts",
      "packages/platform/src/migrate/way-back/steps.ts",
      "packages/platform/tests/integration/way-back/harness.ts",
      "packages/platform/tests/integration/way-back/way-back.test.ts",
      "packages/platform/tests/unit/way-back-steps.test.ts"
    ],
    "risks": [
      "The first standalone run on 049a23801 had 25 passes and one failure. The conflicting-edit case stopped during collection before reconciliation. The archive remained authoritative. The local D1 log gave no cause. The unchanged standalone repeat and combined suite both passed.",
      "Group SIGHUP and SIGKILL were tested directly. No physical terminal was closed. F7 used a shortened driver lifetime and a genuine backend termination. No 30–60 minute single return was run.",
      "Verification used local PostgreSQL 18 and a local Worker. No preview, paid reads, live data, deployment, push or merge. No mounted Ship Commander check was available. Independent re-review remains with the sprint driver."
    ],
    "summary": "AWB-003 F6 and F7 repaired in run.ts and way-back.test.ts. RED on e4efad4d7 with PLATFORM_IT=1 TMPDIR=/tmp pnpm exec vitest run --project integration --no-file-parallelism --reporter=verbose packages/platform/tests/integration/way-back/way-back.test.ts -t 'F6 |F2 names an already' failed all three selected cases. SIGHUP and SIGKILL to isolated CLI groups each left PostgreSQL running after ten seconds, and exit 4 lacked a stop command. The snapshot owner now runs in a separate session with its EOF pipe and CLI wait intact. Exit 4 preserves active clusters and gives a stop command only for confirmed abandoned copies. The runner reserves the advisory session, checks its backend PID from the copy and releases the reservation in finally. All five focused recovery checks passed before commit. The full task paths follow.",
    "tests": [
      {
        "command": "PLATFORM_IT=1 TMPDIR=/tmp pnpm exec vitest run --project integration --no-file-parallelism packages/platform/tests/integration/way-back/way-back.test.ts",
        "output": "Exit 0 on repeat. All 26 tests passed in 673.99s. Both group signals stopped the HTTP server and PostgreSQL before cleanup. Both retries verified changes before authority switched and found one copy of each checked item.",
        "result": "pass"
      },
      {
        "command": "PLATFORM_IT=1 TMPDIR=/tmp pnpm exec vitest run --project integration --no-file-parallelism --reporter=verbose packages/platform/tests/integration/way-back/ packages/platform/tests/integration/archive-journal/",
        "output": "91 passed across 12 files, none skipped, in 1190.12s. The 26 rollback cases and 65 existing regressions passed, including real lock loss, preservation of an active cluster and both group interruptions.",
        "result": "pass"
      },
      {
        "command": "unset PLATFORM_IT DATABASE_URL; pnpm exec vitest run --project unit packages/platform/tests/unit/way-back-steps.test.ts",
        "output": "1 passed. The offline guide left its working directory empty.",
        "result": "pass"
      },
      {
        "command": "PLATFORM_IT=1 TMPDIR=/tmp pnpm exec vitest run --project integration --no-file-parallelism packages/platform/tests/integration/migrate/{snapshot-public-schema,copy-contract}.test.ts -t 'MOVE-COPY-STAGE-RESUME|MOVE-SNAPSHOT-PUBLIC-SCHEMA'",
        "output": "2 passed. The filter excluded remote preview.",
        "result": "pass"
      },
      {
        "command": "unset PLATFORM_IT DATABASE_URL; TMPDIR=\"$(realpath /tmp)\" pnpm test:unit",
        "output": "821 passed, 31 skipped, no failures.",
        "result": "pass"
      },
      {
        "command": "pnpm typecheck && pnpm -C packages/platform typecheck && fallow --version && pnpm fallow:boundaries && pnpm exec biome check --error-on-warnings $(git diff --name-only 18fed4432)",
        "output": "Exit 0. Root and platform typechecks passed. Fallow reported no boundary issues. Biome checked all seven task files without warnings.",
        "result": "pass"
      },
      {
        "command": "pnpm exec tsgo --ignoreConfig --noEmit --strict --skipLibCheck --module Preserve --target ESNext --moduleResolution bundler --allowImportingTsExtensions --allowJs --noUncheckedIndexedAccess --types bun,node packages/platform/tests/{integration/way-back/way-back.test,unit/way-back-steps.test}.ts packages/platform/src/queue/types-ambient.d.ts",
        "output": "Exit 0. Both test files passed strict typechecking.",
        "result": "pass"
      },
      {
        "command": "pnpm run lint on git archive exports of e4efad4d7 and 049a23801",
        "output": "Both exited 0 with identical counts across 1,887 files, 737 warnings and 224 informational diagnostics.",
        "result": "pass"
      },
      {
        "command": "bun -e (local postgres.js advisory-lock comparison with max_lifetime=2)",
        "output": "Exit 0. After 4.2 seconds only the reserved session retained its lock. Terminating that backend released it.",
        "result": "pass"
      },
      {
        "command": "git diff --check 18fed4432 HEAD && git diff --check e4efad4d7 HEAD && git status --porcelain && git rev-parse HEAD",
        "output": "Exit 0. Normal commit hooks passed and the tree was clean. The disposable database was removed. No snapshot owner, old HTTP server or local Worker listener remained.",
        "result": "pass"
      }
    ]
  }
}
```
