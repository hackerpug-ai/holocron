================================================================================
TASK: AWR-002 - Watch shared links while a rehearsal runs, and prove reading never pauses
================================================================================

TASK_TYPE:  FEATURE
PRIORITY:   P0
POINTS:     8
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=nextjs-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

> Proposed By: nextjs-planner
> Sprint: oc-archive-way-back
> Effort: 2 (It only reads, but its proof needs the reader, the archive door, Postgres and two rehearsals running together, and a missed or wrongly counted sample shows only in such a run.)
> Covers: UC-MIGR-04/AC-2

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

The operator runs a rehearsal under one command that keeps opening the shared links he names, and reads whether every open gave the right answer from before the rehearsal began until after it ended.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never retry an open or leave a failed one out of the report.
- Never report a pass from stored copies alone.
- Never contact docs.holocrnlib.com or a production archive.
- Never print a whole share token or send a credential to the reader.
- Never write to the archive, the old system or the reader.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] The way-back rehearsal and the abandonment both run under the watch on this machine, and both reports pass.
- [ ] Each kind of bad open in AC-2, happening once, gives exit 1 with the document, the time and what came back.
- [ ] A run answered only from stored copies exits 4.
- [ ] The link the rehearsal withdrew stays withdrawn on the reader to the end, with an open after its stored copy ran out.
- [ ] A bad start never runs the command.
- [ ] tests/integration/links/check.test.ts and list.test.ts pass unchanged.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: Read on main at f7e134d70; link-watch.ts does not exist and holo links has only list and check, so nothing of this task is built. holo links check opens every link once, compares it with a second reader and tries each request three times. packages/web/scripts/poll-circulating-token.sh prints a status each second for one https link, but cannot tell a stored copy, the withdrawn page's text or which server answered, and knows nothing of figures. AWJ-002 is to prove that the archive's reads do not change while paused, one call at a time.

Gap: Nothing shows that a link kept opening all the way through a rehearsal, and a simple poll would mislead: the reader serves its stored copy for up to 60 seconds after the archive stops answering.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: Every open answers through both rehearsals [PRIMARY]
  GIVEN: a reader bound to a local archive, documents shared before the split, one of them with a figure, a link withdrawn before the split, and an old system holding the same documents
  WHEN:  the operator runs the way-back rehearsal under the watch, and then, on an archive stopped partway through its copy, the abandonment under the watch
  THEN:  both commands do their work, and each report shows that every open of a live link gave its own title, text and figure bytes, every open of the withdrawn link gave the withdrawn page, and the opens began before the command and ended after it; both exit 0

AC-2: One bad open is never hidden
  GIVEN: a watched command that is still running
  WHEN:  a link once gives an error, the withdrawn page, other text, other figure bytes, no answer in time or an answer from another server, or a withdrawn link once gives a document
  THEN:  the watch goes on and the command is not disturbed; the report names the document, the time, what came back and how many opens failed, and the exit code is 1 even if every later open was good

AC-3: A stored copy is not proof
  GIVEN: a reader that keeps a copy of a page for 60 seconds
  WHEN:  a watch ends
  THEN:  the report counts opens the archive answered apart from opens a stored copy answered; a live link with no direct answer while the command ran, or no direct page after it ended, gives exit 4 and says so

AC-4: A link withdrawn in the rehearsal stays withdrawn
  GIVEN: the live link the way-back rehearsal withdraws, opened on the reader before it started
  WHEN:  that link is opened again from one minute after the withdrawal until both that minute has passed and the rehearsal has ended with the old system the truth, with at least one open after both
  THEN:  every one of those opens gives the withdrawn page, and its figure is not found

AC-5: It does not start on a bad footing
  GIVEN: a document id the archive does not have or never shared, no live link among those named, the live site or production named, no command given, or a reader that is not served by the archive
  WHEN:  the operator starts the watch
  THEN:  it exits 2 with the reason and the command never starts; if a named link already fails to open, or the archive or reader cannot be read, it exits 4 and the command never starts

AC-6: The watched command keeps its own result
  GIVEN: a watched command that fails, or one the operator stops with Ctrl-C
  WHEN:  it ends
  THEN:  its own output was shown as it ran, the watch still finishes and prints its report with the command's exit code, and the watch exits with that code when every open was good

AC-7: It only reads, and leaks nothing
  GIVEN: any watch, good or bad
  WHEN:  its requests, output and errors are examined
  THEN:  it sent only SELECT statements to the archive and only GET requests to the reader, with no credential, and printed no whole share token


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/web/link-watch.ts (NEW)
- packages/platform/src/web/link-check.ts (MODIFY)
- packages/platform/src/cli/commands/links.ts (MODIFY)
- packages/platform/src/cli/holo.ts (MODIFY)
- packages/platform/tests/integration/links/watch.test.ts (NEW)
- packages/platform/tests/integration/links/reading-never-pauses.test.ts (NEW)

writeProhibited:
- packages/platform/src/migrate/ — The rehearsals run as they are; the watch starts them as commands and shares no code with them.
- packages/platform/src/way-back/ — The old system's pause and its check of withdrawals and keys are on main and finished.
- packages/platform/src/web/share-state.ts — holo archive on main reads its helpers too; readShareState already gives the links, states and figure hashes.
- packages/web/ — The reader is AWR-001 and the finished links outcome. Tests may build it and start it.
- packages/archive/ — The archive is another part. Tests may import its harness.
- packages/platform/tests/integration/way-back/ — Its tests belong to the old-system code on main and to the AWB tasks; their harness may be imported.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Reuse link-check.ts for reading a page, telling the withdrawn page apart and checking which server answered.
- Use the flags, MIGRATE_EXIT codes, token preview and redaction of holo links check.
- Start the command from its argument list, never through a shell.
- Prove AC-1 and AC-4 with the built reader, the real archive Worker and the real holo commands.
- Pass the commit hooks and commit the work.

Ask First:
- Changing what holo links check does or prints.
- Counting any answer other than the expected one as good.
- Letting the watch run against the live site.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/platform/src/web/link-watch.ts (NEW): Opens the links on a steady beat around a command and gives the verdict
- packages/platform/src/web/link-check.ts (MODIFY): Lets the watch make one single-try read; links check keeps its retries
- packages/platform/src/cli/commands/links.ts (MODIFY): The watch subcommand, its usage and its report
- packages/platform/src/cli/holo.ts (MODIFY): One help line beside links check and links list
- packages/platform/tests/integration/links/watch.test.ts (NEW): Bad opens, stored copies, bad starts, command results and leaks
- packages/platform/tests/integration/links/reading-never-pauses.test.ts (NEW): Both real rehearsals under the watch on the built reader

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/platform/src/web/link-check.ts [PRIMARY PATTERN]
   - Focus: read(), which tries three times and must not here; calmPage, documentContent and checkOrigin
2. packages/platform/src/cli/commands/links.ts
   - Focus: Flags, the reader configured for a named archive, previews, redaction and exit codes
3. packages/web/proxy.ts
   - Focus: serveDocument: 200 pages are stored for 60 seconds under the path alone, 404 pages on the archive are not
4. packages/web/e2e/oc-links-open-on-cloud-archive/archive-reader.test.mjs
   - Focus: Building the rehearsal reader and running it with the archive Worker in one Wrangler process
5. packages/platform/tests/integration/links/check.test.ts
   - Focus: How the links commands are tested through bin/holo with a local archive

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- Comparing documents with the live site: holo links check already does it.
- Making the changes, running the way back or abandoning the move (AWB-002 to AWB-004).
- The try-again page itself (AWR-001); the watch counts it as a failed open.
- Watching the link the rehearsal withdraws with the command; the test opens it directly.
- Emptying the rehearsal archive afterwards: its links stop opening then, so end the watch first.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- Both real rehearsals pass under the watch, on the built reader.
- A single bad open among many good ones gives exit 1 and is named.
- Stored copies are counted apart and cannot give a pass alone.
- The command starts only after every named link was read and checked.
- No whole token, credential or write leaves the watch.

Should check:
- The opens start before the command and end after it, shown by times in the report.
- holo links check behaves as before.
- Ctrl-C reaches the command and still gives a report.
- No Worker or test database is left behind.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Use test-first development with real dependencies. Report one test_summary with summary, changed_files, tests (command, result, output) and risks. Obtain independent review of the exact commit. Product verification follows landing.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** AWB-002 (The proof runs holo migrate abandon under the watch, on an archive stopped partway through its copy.), AWB-004 (The proof runs holo migrate rehearse-way-back under the watch, and reuses that task's harness, which supplies HOLO_ARCHIVE_KEY.)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "exclusive_resources": [
    "packages/web Worker build (one at a time on this machine)",
    "packages/archive local wrangler dev port 8791"
  ],
  "guardrails": {
    "write_allowed": [
      "packages/platform/src/web/link-watch.ts (NEW)",
      "packages/platform/src/web/link-check.ts (MODIFY)",
      "packages/platform/src/cli/commands/links.ts (MODIFY)",
      "packages/platform/src/cli/holo.ts (MODIFY)",
      "packages/platform/tests/integration/links/watch.test.ts (NEW)",
      "packages/platform/tests/integration/links/reading-never-pauses.test.ts (NEW)"
    ],
    "write_prohibited": [
      "packages/platform/src/migrate/ (The rehearsals run as they are; the watch starts them as commands and shares no code with them.)",
      "packages/platform/src/way-back/ (The old system's pause and its check of withdrawals and keys are on main and finished.)",
      "packages/platform/src/web/share-state.ts (holo archive on main reads its helpers too; readShareState already gives the links, states and figure hashes.)",
      "packages/web/ (The reader is AWR-001 and the finished links outcome. Tests may build it and start it.)",
      "packages/archive/ (The archive is another part. Tests may import its harness.)",
      "packages/platform/tests/integration/way-back/ (Its tests belong to the old-system code on main and to the AWB tasks; their harness may be imported.)"
    ]
  },
  "requirements": [
    {
      "description": "holo links watch opens the named links from before a command starts until after it ends, and passes when every live link gave its document and every withdrawn link the withdrawn page.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "Each open is one request, never retried, and any answer other than the expected one fails the watch and is named with its time.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "A pass needs, for each live link, at least one direct answer from the archive during the command and one direct page read after it.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "On the bound reader a link withdrawn during the rehearsal never opens its document again once the 60-second stored copy has run out, shown by at least one open after that and after the rehearsal's end.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    },
    {
      "description": "Every named link is read and checked once before the command starts, and the live site is refused by name before any request.",
      "id": "AC-5",
      "type": "acceptance_criterion"
    },
    {
      "description": "The watch never changes, hides or restarts the command, reports after it ends however it ends, and passes its failure on.",
      "id": "AC-6",
      "type": "acceptance_criterion"
    },
    {
      "description": "The watch changes nothing on either side, opens links as a stranger would, and names links by document id and title.",
      "id": "AC-7",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/platform/src/web/link-check.ts",
    "packages/platform/src/cli/commands/links.ts",
    "packages/platform/src/cli/holo.ts"
  ],
  "task_id": "AWR-002",
  "task_type": "FEATURE",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->

## Handoff

```json
{
  "commit_sha": "9cc2ce11190debbbab1cee8aaeafc3a150a12a84",
  "task": "AWR-002",
  "test_summary": {
    "changed_files": [
      "packages/platform/src/cli/commands/links.ts",
      "packages/platform/src/cli/holo.ts",
      "packages/platform/src/web/link-check.ts",
      "packages/platform/src/web/link-watch.ts",
      "packages/platform/tests/integration/links/reading-never-pauses.test.ts",
      "packages/platform/tests/integration/links/watch.test.ts"
    ],
    "risks": [
      "Each watched GET uses a fresh connection. This trades connection reuse for reliable observation of failed requests.",
      "F3 and F5 remain advisory. A descendant holding inherited output pipes can delay the report indefinitely. Closing the watch's output pipe early can lose the report and produce a misleading D1 error.",
      "F6 remains the accepted reference limitation. The opening read supplies the comparison for text and figures without stored hashes.",
      "The unit and integration runs used a process-local proxy to refuse outbound HTTPS, including the existing preview access failure test. No deployment or publication. Independent review of the repair remains with the sprint driver."
    ],
    "summary": "AWR-002 F1 fixed by disabling connection reuse only for watch reads. The retry policy for links check is unchanged. RED on ce3aac921 with Bun 1.4.5 and `PLATFORM_IT=1 TMPDIR=/tmp pnpm exec vitest run --project integration --no-file-parallelism packages/platform/tests/integration/links/watch.test.ts --reporter=verbose -t 'AC-2 F1'` failed all six cases. A FIN or TCP reset before headers on the third live page, withdrawn page or figure GET produced five requests for four reported opens, exit 0 and zero failures. All six then passed with exit 1, one failure and matching request counts. F2 and F4 also reproduced before their fixes. Ctrl-C during the cache wait now preserves the report, and watch help explains exit precedence.",
    "tests": [
      {
        "command": "PLATFORM_IT=1 TMPDIR=/tmp pnpm exec vitest run --project integration --no-file-parallelism packages/platform/tests/integration/links/{check,list,watch,reading-never-pauses}.test.ts --reporter=verbose",
        "output": "69/69 passed in 643.04s on the repair commit. Watch 35 including all six F1 cases, F2 and F4. Unchanged check 21 and list 11. Both real rehearsals passed on the built reader, local archive and disposable Postgres 18.",
        "result": "pass"
      },
      {
        "command": "TMPDIR=\"$(realpath /tmp)\" pnpm test:unit",
        "output": "821 passed, 31 skipped across 116 passing and 5 skipped files in 27.67s.",
        "result": "pass"
      },
      {
        "command": "pnpm typecheck && pnpm -C packages/platform typecheck",
        "output": "Both typechecks exited 0.",
        "result": "pass"
      },
      {
        "command": "pnpm exec tsgo --ignoreConfig --noEmit --strict --skipLibCheck --module Preserve --target ESNext --moduleResolution bundler --allowImportingTsExtensions --allowJs --noUncheckedIndexedAccess --types bun,node packages/platform/tests/integration/links/{watch,reading-never-pauses}.test.ts packages/platform/src/queue/types-ambient.d.ts",
        "output": "Strict test typecheck exited 0.",
        "result": "pass"
      },
      {
        "command": "pnpm exec biome check --error-on-warnings packages/platform/src/{web/link-{check,watch},cli/commands/links,cli/holo}.ts packages/platform/tests/integration/links/{watch,reading-never-pauses}.test.ts",
        "output": "All six task files passed with no warnings.",
        "result": "pass"
      },
      {
        "command": "pnpm fallow:boundaries",
        "output": "No violations. Three existing parent-directory entry points were skipped.",
        "result": "pass"
      },
      {
        "command": "pnpm run lint",
        "output": "Clean export of the repair commit. 1,892 files checked, 737 warnings and 224 informational diagnostics, exit 0.",
        "result": "pass"
      },
      {
        "command": "git diff --check ce3aac921 HEAD && git diff --check 328a604e2 HEAD && git diff --exit-code 328a604e2 HEAD -- packages/platform/tests/integration/links/{check,list}.test.ts",
        "output": "Both diffs clean. Existing check and list tests unchanged.",
        "result": "pass"
      },
      {
        "command": "git status --porcelain; lsof -nP -iTCP:8791 -sTCP:LISTEN; ps -Ao comm; find /tmp/ .tmp -maxdepth 1",
        "output": "Clean tree at the tested SHA. No listener, Worker, Postgres process, door pidfile, temporary archive, test database directory, lint export or reader build remained.",
        "result": "pass"
      }
    ]
  }
}
```
