================================================================================
TASK: LNK-002 - Check every public link on the cloud-served reader against docs.holocrnlib.com with `holo links check`
================================================================================

TASK_TYPE:  FEATURE
PRIORITY:   P0
POINTS:     8
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

> Proposed By: mastra-planner
> Sprint: oc-links-open-on-cloud-archive
> Effort: 2 (At 8 points it rates 2: it compares pages, figures and withdrawn answers from two servers, and a wrong pass here would send readers to broken links, but it only reads and local servers can prove every case.)
> Covers: UC-MIGR-02/AC-2, UC-MIGR-02/AC-3

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

One command opens every public link on the cloud-served reader, compares it with docs.holocrnlib.com by content and figure bytes, and names every link that does not match.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never count a link as matched unless its page and every one of its figures were read in full from both readers.
- Never change either side: only SELECT statements to the archive and only GET requests to the readers.
- Never send a credential to a reader; the check opens links as a stranger would.
- Never print a full share token; the document id and title identify the link.
- Never flood docs.holocrnlib.com: it is served from the home device, so keep requests few at a time.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] Two readers with the same documents and figures in different page code match and exit 0.
- [ ] Each kind of difference is named on the right link and exits 1.
- [ ] A withdrawn link passes only with the same answer as a never-minted token.
- [ ] The same server, or a reader not served by the archive, is refused with exit 2 before any comparison.
- [ ] Unread links and an archive with no live link never pass.
- [ ] A recorded share the archive does not hold live stops the check and is named.
- [ ] An oversize body is reported on its own line with its size.
- [ ] The archive's rows are unchanged and the readers saw only GET requests without credentials.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: `holo reader:verify-circulating-tokens` compares a reader with a saved file. It calls a withdrawn link missing, never reads a figure, and sees two readers as one server when both send only x-holocron-cache.

Gap: Nothing can say whether each public link opens on the cloud archive with the same document and figures as today, or which links do not.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: Matching links pass by content and figure bytes [PRIMARY]
  GIVEN: an archive with live links, some with figures, and two readers that serve the same documents inside different page code
  WHEN:  the operator runs the check
  THEN:  every live link reads matched because its title, its whole body and the sha256 of each figure's bytes are the same on both readers; the output shows how many figures were compared; and the command exits 0

AC-2: Every link that differs is named
  GIVEN: live links where one has a changed word far down the body, one has another document's content, one has a figure with different bytes, one has a figure only one reader serves, and one is missing from one reader
  WHEN:  the operator runs the check
  THEN:  each of those links is named with its title, document id, shortened token and what differs; every other link still reads matched; and the command exits 1

AC-3: A withdrawn link counts as withdrawn, not missing
  GIVEN: an archive link that kept its token and was made private, while docs.holocrnlib.com may still show it
  WHEN:  the operator runs the check
  THEN:  it reads withdrawn when the cloud reader answers it exactly as it answers a token made up for this run: 404, the calm withdrawn page, the same body bytes and cache-control, and no cache header; if any of that differs, the link is named and the command exits 1; and whether the baseline still shows it is only a note

AC-4: The two readers must be different servers
  GIVEN: two addresses that are the same server, a baseline that says the archive answered it, or a reader under test whose answers do not say x-holocron-origin: archive
  WHEN:  the operator runs the check
  THEN:  it compares nothing, prints BASELINE_SAME_SERVER for the first two or says that the reader is not served by the archive for the third, and exits 2; a baseline with no x-holocron-origin header is accepted

AC-5: A link that could not be read is never a match
  GIVEN: a reader that times out, refuses the connection, redirects or answers with a server error for some links or all of them, or an archive with no live link
  WHEN:  the operator runs the check
  THEN:  after a few bounded retries each unread link is named as not checked, with which side failed; nothing unread counts as matched, missing or withdrawn; and the command exits 4, or 1 if another link differs

AC-6: The recorded share must be on the archive
  GIVEN: the note of the share made before the snapshot, and an archive that holds it live, or lacks it, or holds it withdrawn or under another document
  WHEN:  the operator runs the check with that note
  THEN:  when the link is there and live its result has its own line; otherwise the check stops before opening any link, names the note's title and document id, and exits 1; an unreadable note exits 2; and without a note the output says the recorded share was not checked

AC-7: Oversize bodies have their own line
  GIVEN: an archive with a live link whose body is larger than the archive's row limit in bytes
  WHEN:  the operator runs the check
  THEN:  the link is counted and named with its size on the oversize line; if it does not open and match, it is reported there and not as missing, and the command exits 1; and the oversize line is printed even when the count is 0

AC-8: The check changes nothing
  GIVEN: any run, whatever its result
  WHEN:  the archive's rows and the requests both readers received are examined
  THEN:  the archive is unchanged, both readers received only GET requests for link pages and their figures, and no credential was sent to either


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/web/link-check.ts (NEW)
- packages/platform/src/web/link-check.test.ts (NEW)
- packages/platform/src/web/share-state.ts (MODIFY)
- packages/platform/src/cli/commands/links.ts (MODIFY)
- packages/platform/src/cli/holo.ts (MODIFY)
- packages/platform/tests/integration/links/** (NEW)

writeProhibited:
- packages/platform/src/web/circulating-tokens.ts — The older file-baseline check keeps its behavior and its fixed error codes. Import its exported helpers if they fit.
- packages/platform/tests/integration/sprint06-circulating-tokens.test.ts — It protects the older check and must pass unedited.
- packages/platform/src/cli/commands/clients.ts — LNW-002 of oc-library-names-writer is changing it now.
- packages/archive/ — The row limit and config are read as data; no archive change is needed.
- packages/web/ — The reader and its headers belong to the LOC tasks and nextjs-planner.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Hash each figure as it streams, and compare byte counts as well as sha256.
- Print both addresses, each reader's x-holocron-version when present, and the UTC time, so a result can be dated.
- Keep the check usable before the reader is deployed: take addresses from flags as well as from config.
- Pass the commit hooks and commit the work.

Ask First:
- Changing a command name, flag, result word or exit code in context.x-interface.
- Treating any real difference as acceptable to get a pass.
- Running the check against docs.holocrnlib.com more than a few times while developing.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/platform/src/web/link-check.ts (NEW): Fetches, compares and gives each link its result
- packages/platform/src/cli/commands/links.ts (MODIFY): The check subcommand, its flags, summary and exit codes
- packages/platform/src/cli/holo.ts (MODIFY): Help for the new check, and a pointer to it from the older one
- packages/platform/src/web/link-check.test.ts (NEW): Quick checks of the content comparison, in the unit lane
- packages/platform/tests/integration/links/** (NEW): Runs bin/holo against a real local archive and two real HTTP readers

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/platform/src/web/circulating-tokens.ts [PRIMARY PATTERN]
   - Focus: The older check: its body extraction and entity handling, and the gaps to avoid. It compares only 240 characters, ignores figures, and tells servers apart by x-holocron-cache
2. packages/web/app/(public)/d/[token]/page.tsx
   - Focus: What a document page contains and where title and body sit; not-found.tsx beside it is the withdrawn page
3. packages/web/components/organisms/DocumentBody.tsx
   - Focus: How the body and its figures are rendered; figure addresses are /d/<token>/assets/<id>, and each appears twice
4. packages/platform/src/migrate/load/d1-import.ts
   - Lines: 55-80
   - Focus: How the archive's row limit is read from limits.ts as data
5. packages/platform/tests/integration/sprint06-circulating-tokens.test.ts
   - Focus: How the older check is run against two local readers

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- Running the check on the deployed rehearsal reader, and the private-window browser sample: those are the walk
- Making a link private on the rehearsal archive when none is: a step of the walk, because this command only reads
- The page head, preview image, date line and category: the head names the reader's own address, and the reader's own tests cover the rest
- Pictures hosted on other sites
- Changing or removing reader:record-circulating-tokens and reader:verify-circulating-tokens
- Checking the production archive

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- No unread, truncated, redirected or skipped page or figure can end as matched.
- The whole body is compared; a change near its end is caught.
- A withdrawn link is judged against a fresh made-up token, and two identical error pages do not pass as the withdrawn page.
- Servers are told apart by address and x-holocron-origin, and a baseline without that header is accepted.
- The check only reads, sends no credential and prints no full token.

Should check:
- Exit 1 wins when one link differs and another could not be read.
- Figures are hashed while streaming.
- Requests to the baseline are limited and time out.
- The older reader commands behave as before.
- The summary counts add up to the number of links listed.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Use test-first development with real dependencies. Report one test_summary with summary, changed_files, tests (command, result, output) and risks. Obtain independent review of the exact commit. Product verification follows landing.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** LNK-001 (It imports the share-state reader for the links to open and adds its subcommand to the links command group.)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "guardrails": {
    "write_allowed": [
      "packages/platform/src/web/link-check.ts (NEW)",
      "packages/platform/src/web/link-check.test.ts (NEW)",
      "packages/platform/src/web/share-state.ts (MODIFY)",
      "packages/platform/src/cli/commands/links.ts (MODIFY)",
      "packages/platform/src/cli/holo.ts (MODIFY)",
      "packages/platform/tests/integration/links/** (NEW)"
    ],
    "write_prohibited": [
      "packages/platform/src/web/circulating-tokens.ts (The older file-baseline check keeps its behavior and its fixed error codes. Import its exported helpers if they fit.)",
      "packages/platform/tests/integration/sprint06-circulating-tokens.test.ts (It protects the older check and must pass unedited.)",
      "packages/platform/src/cli/commands/clients.ts (LNW-002 of oc-library-names-writer is changing it now.)",
      "packages/archive/ (The row limit and config are read as data; no archive change is needed.)",
      "packages/web/ (The reader and its headers belong to the LOC tasks and nextjs-planner.)"
    ]
  },
  "requirements": [
    {
      "description": "For every live link, the check compares the title, the whole body and the sha256 of every figure's bytes between the cloud-served reader and the baseline, ignoring page code and the reader's own address, and reports how many links and figures matched.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "Every live link whose document or figures differ, or which only one reader serves, is named with the kind of difference, and any such link makes the command exit 1.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "A withdrawn link passes only when the cloud reader's answer has the same status 404, calm withdrawn page, body bytes and cache-control as a never-minted token and neither carries x-holocron-cache. It is counted as withdrawn, and the baseline's answer does not change the verdict.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "The check refuses with exit 2, before comparing anything, when both addresses are one server, when the baseline says the archive answered, or when the reader under test does not say so. It uses x-holocron-origin, not x-holocron-cache.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    },
    {
      "description": "Timeouts, refused connections, redirects and server errors are retried a bounded number of times and then reported as not checked. No unread link is a match, an archive with no live link is not a pass, and the command exits 4 unless a difference makes it 1.",
      "id": "AC-5",
      "type": "acceptance_criterion"
    },
    {
      "description": "Given the recorded share's note, the check first confirms that the archive holds that token live under that document id, and stops, names it and exits 1 if not. Without a note it says so in the result.",
      "id": "AC-6",
      "type": "acceptance_criterion"
    },
    {
      "description": "Links whose stored body exceeds the archive's row limit are always reported on their own line with their size in bytes, never as missing.",
      "id": "AC-7",
      "type": "acceptance_criterion"
    },
    {
      "description": "The check sends only SELECT statements to the archive and only GET requests to the readers, with no credential.",
      "id": "AC-8",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/platform/src/web/share-state.ts",
    "packages/platform/src/cli/commands/links.ts",
    "packages/platform/src/cli/holo.ts"
  ],
  "task_id": "LNK-002",
  "task_type": "FEATURE",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->

## Handoff

```json
{
  "commit_sha": "375cf2e9c2fb118ce2a4748a50d12f7d9e380518",
  "task": "LNK-002",
  "test_summary": {
    "changed_files": [
      "packages/platform/src/cli/commands/links.ts",
      "packages/platform/src/cli/holo.ts",
      "packages/platform/src/web/link-check.test.ts",
      "packages/platform/src/web/link-check.ts",
      "packages/platform/src/web/share-state.ts",
      "packages/platform/tests/integration/links/check.test.ts"
    ],
    "risks": [
      "F-LNK-002-5 still relies on hoisted parse5 7.3.0. Declaring it directly requires a package manifest change outside the approved scope.",
      "The temporary built-reader harness stalled on stdin and was stopped. Running it from a file exposed a missing archive binding and an invalid fixture asset ID. Enabling the binding and using a UUID resolved both. Two loopback addresses shared one build for this check.",
      "The contract checker printed existing out-of-scope diagnostics in hive/fleet-router.ts and queue/backend.ts. The full platform typecheck passed.",
      "The mounted check tool was unavailable, so project checks ran directly. Independent review and live rehearsal remain with the driver. No production access, remote writes, deployment, push or merge occurred."
    ],
    "summary": "All four new CLI regressions failed before the fixes and now pass. F-LNK-002-1 normalizes both configured reader origins on both pages while preserving external destinations. F-LNK-002-2 requests nested figure paths once per reader and reports shared absences and one-sided failures. F-LNK-002-3 preserves indentation inside preformatted text. F-LNK-002-4 preserves malformed escapes on the wire without retrying the page. F-LNK-002-5 remains a driver follow-up as directed. The three remediation commits changed only the checker and its two test files. All commit hooks passed.",
    "tests": [
      {
        "command": "pnpm test:integration packages/platform/tests/integration/links/check.test.ts -t F-LNK-002",
        "output": "4 passed after initially reproducing all four failures.",
        "result": "pass"
      },
      {
        "command": "pnpm test:unit packages/platform/src/web/link-check.test.ts",
        "output": "8 passed, including encoded slashes and malformed escapes.",
        "result": "pass"
      },
      {
        "command": "pnpm test:integration --maxWorkers=1 packages/platform/tests/integration/links",
        "output": "32 passed across check and list using local D1 and loopback HTTP.",
        "result": "pass"
      },
      {
        "command": "node /tmp/lnk002-425ef/check-built.mjs",
        "output": "Exit 0 with the built web reader and local D1 and R2. Three live links matched, one withdrawal passed and one figure matched. Both readers returned 404 once for images/q1.png, reported as missing on both.",
        "result": "pass"
      },
      {
        "command": "PLATFORM_IT=1 pnpm test:integration packages/platform/tests/integration/sprint06-circulating-tokens.test.ts",
        "output": "4 passed unedited with private Postgres, Mastra and two local Workers. Owned services stopped.",
        "result": "pass"
      },
      {
        "command": "BUN_INSTALL=\"$(dirname \"$(dirname \"$(readlink -f \"$(command -v bun)\")\")\")\" pnpm test:integration tests/integration/sprint01-holo-install-path.test.ts",
        "output": "3 passed.",
        "result": "pass"
      },
      {
        "command": "pnpm test:cli packages/archive/tests/harness/cli-harness.test.ts packages/archive/tests/sprint-01/cli-list-clients.test.ts",
        "output": "5 passed.",
        "result": "pass"
      },
      {
        "command": "pnpm test:unit --maxWorkers=1 --testTimeout=30000",
        "output": "819 passed, 31 skipped, 0 failed.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run typecheck",
        "output": "Exit 0.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/platform typecheck",
        "output": "Exit 0.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/platform run typecheck:contract",
        "output": "Exit 0. MCP and tools contract checks passed.",
        "result": "pass"
      },
      {
        "command": "pnpm exec tsgo --ignoreConfig --noEmit --strict --skipLibCheck --noUncheckedIndexedAccess --target esnext --module preserve --allowJs --allowImportingTsExtensions --types node,bun packages/platform/tests/integration/links/check.test.ts",
        "output": "Exit 0.",
        "result": "pass"
      },
      {
        "command": "pnpm exec biome check --error-on-warnings packages/platform/src/cli/holo.ts packages/platform/src/cli/commands/links.ts packages/platform/src/web/link-check.ts packages/platform/src/web/link-check.test.ts packages/platform/src/web/share-state.ts packages/platform/tests/integration/links/check.test.ts",
        "output": "All six files passed.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run lint",
        "output": "Exit 0 on a clean export of all 15,563 tracked entries. Biome reported 739 warnings and 219 informational diagnostics.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run fallow:boundaries",
        "output": "Exit 0. No boundary violations.",
        "result": "pass"
      },
      {
        "command": "python3 scripts/check-kb-release-gates.py",
        "output": "Archive, web and monitor gates matched.",
        "result": "pass"
      },
      {
        "command": "git diff --check 6ed501e9b HEAD",
        "output": "Exit 0. Six authorized paths changed since the task base.",
        "result": "pass"
      },
      {
        "command": "git status --short",
        "output": "Clean worktree.",
        "result": "pass"
      }
    ]
  }
}
```
