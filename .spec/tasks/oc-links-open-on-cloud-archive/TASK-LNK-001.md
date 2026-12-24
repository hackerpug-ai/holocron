================================================================================
TASK: LNK-001 - List every public link on a cloud archive, live and withdrawn, with `holo links list`
================================================================================

TASK_TYPE:  FEATURE
PRIORITY:   P0
POINTS:     3
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

> Proposed By: mastra-planner
> Sprint: oc-links-open-on-cloud-archive
> Effort: 1 (It only reads and a local archive checks it at once, but it adds a command group, a share-state reader that LNK-002 reuses, and one line of dispatch in holo.ts, so it spans several files.)
> Covers: UC-MIGR-02/AC-1

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

The operator can print every public link a named cloud archive holds, each once, with its title and whether it is live or withdrawn.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never write to any archive: every statement this command sends is a SELECT.
- Never report a failed read as zero links.
- Never print a full share token unless the operator asked for the links, and never in an error.
- Never print or log a Cloudflare credential.
- Never leave out a withdrawn link: the read must not filter on is_public.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] Every link on a real local archive is listed once with the right title, figure count and state.
- [ ] An archive with no links prints zero counts and exits 0.
- [ ] Each kind of failed read exits 4 with a reason and no count.
- [ ] A missing, unknown or production target exits 2 before any network call, and the archive's rows are unchanged after every run.
- [ ] Full tokens appear only in the output that was asked to show links.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: The archive keeps share state in documents.share_token and documents.is_public. `holo migrate parity` compares those rows with the snapshot, but prints only the differences.

Gap: No command shows the operator the whole set of public links, so the set to check before the switch is not known.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: Every link is listed once with its title and state [PRIMARY]
  GIVEN: an archive holding live links, a link that kept its token and was made private, and documents that were never shared
  WHEN:  the operator lists the links of that archive
  THEN:  each link appears exactly once with its title, document id, number of attached figures and the word live or withdrawn; documents with no token do not appear; and the last line counts all, live and withdrawn links

AC-2: An archive with no links says so
  GIVEN: an archive that holds documents but no share token
  WHEN:  the operator lists its links
  THEN:  the output says 0 links, 0 live, 0 withdrawn, and the command exits 0

AC-3: A list that cannot be read is never shown as empty
  GIVEN: a missing or refused Cloudflare credential, an unreachable database, or an answer that is not a list of links
  WHEN:  the operator lists the links
  THEN:  the command prints a plain reason with no credential in it, prints no count, and exits 4

AC-4: The archive must be named, and nothing is written
  GIVEN: a call that names no archive, names production or an environment the archive's config does not declare, or passes an unknown flag
  WHEN:  the operator runs the command
  THEN:  it exits 2 before contacting anything and says which archives can be named; and across every run of this command the archive's rows stay as they were

AC-5: Whole link addresses appear only when asked for
  GIVEN: an archive with live and withdrawn links
  WHEN:  the operator lists them, first plainly and then asking for the links
  THEN:  the plain output, its JSON form and every error show only the first 8 characters of a token followed by …; when asked, each row also shows its full /d/<token> path


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/web/share-state.ts (NEW)
- packages/platform/src/cli/commands/links.ts (NEW)
- packages/platform/src/cli/holo.ts (MODIFY)
- packages/platform/tests/integration/links/** (NEW)

writeProhibited:
- packages/platform/src/cli/commands/clients.ts — LNW-002 of oc-library-names-writer is changing it now. Import what it already exports.
- packages/platform/src/migrate/ — The move's code is landed and has its own checks. Import what it already exports.
- packages/archive/ — The list needs no archive change; its config and test harness are only read.
- packages/web/ — The reader belongs to the LOC tasks and nextjs-planner.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Read packages/archive/wrangler.jsonc as data; never import archive source into platform source.
- Keep the command group's flags in its own file; holo.ts only hands over and lists it in the help.
- Test through the real bin/holo against a run-scoped local archive.
- Pass the commit hooks and commit the work.

Ask First:
- Changing a command name, flag or exit code in context.x-interface.
- Letting the command read the production archive.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/platform/src/web/share-state.ts (NEW): Reads an archive's links; LNK-002 imports it
- packages/platform/src/cli/commands/links.ts (NEW): The links command group, its flags, its exit codes and the list output
- packages/platform/src/cli/holo.ts (MODIFY): Hands links to its group and lists it in the help
- packages/platform/tests/integration/links/** (NEW): Checks the list through bin/holo on a real local archive

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/platform/src/cli/commands/clients.ts [PRIMARY PATTERN]
   - Focus: A group with its own flags, --env and --local targets, padded columns, and refusals. executeSql shows how --local reaches a run-scoped D1
2. packages/platform/src/migrate/load/cf-api.ts
   - Focus: archiveTarget and createCfApi().rows: the remote D1 read with retries, named failures and no credential in messages
3. packages/platform/src/migrate/share-links.ts
   - Focus: The share-state query, 0/1 against boolean live states, and the 8-character token rule
4. packages/platform/src/cli/holo.ts
   - Lines: 395-495, 1632-1670
   - Focus: The help text, and how clients, migrate and hive are handed over before the shared parser
5. packages/archive/tests/harness/door-harness.ts
   - Lines: 296-345
   - Focus: createLocalArchive: a real local D1 with the archive's own migrations

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- Listing the production archive: it is empty until the switch, and oc-switch-never-breaks-links can widen the target then
- Links whose token the door already cleared: nothing is left to list, and they read as never minted
- Links made on the old system after the snapshot: `holo migrate parity` compares the two sets
- Making, withdrawing or restoring a link
- Opening the links (LNK-002)

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- The read has no is_public filter and each token appears once.
- No path turns a failed read into zero links.
- Only SELECT statements are sent, and the target is always named.
- No full token or credential reaches output that did not ask for links.

Should check:
- Titles with quotes, newlines or non-Latin text stay on one line.
- Figure counts match document_assets.
- Other holo commands still parse as before.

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
      "packages/platform/src/web/share-state.ts (NEW)",
      "packages/platform/src/cli/commands/links.ts (NEW)",
      "packages/platform/src/cli/holo.ts (MODIFY)",
      "packages/platform/tests/integration/links/** (NEW)"
    ],
    "write_prohibited": [
      "packages/platform/src/cli/commands/clients.ts (LNW-002 of oc-library-names-writer is changing it now. Import what it already exports.)",
      "packages/platform/src/migrate/ (The move's code is landed and has its own checks. Import what it already exports.)",
      "packages/archive/ (The list needs no archive change; its config and test harness are only read.)",
      "packages/web/ (The reader belongs to the LOC tasks and nextjs-planner.)"
    ]
  },
  "requirements": [
    {
      "description": "The list comes from the archive's own share state: one row for each document with a share_token, live when is_public is 1 and withdrawn otherwise, with title, document id and figure count, and a closing count of all, live and withdrawn links.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "An archive with no share token prints zero counts and exits 0.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "A failed or malformed read exits 4 with a plain reason, never a count and never a credential.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "The command needs an explicit non-production archive, refuses anything else with exit 2 before any network call, and sends the database nothing but SELECT statements.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    },
    {
      "description": "Tokens are shortened to 8 characters and \u2026 in all output unless the operator asks for the links, which adds the full /d/<token> path to each row.",
      "id": "AC-5",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/platform/src/cli/holo.ts"
  ],
  "task_id": "LNK-001",
  "task_type": "FEATURE",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->

## Handoff

```json
{
  "commit_sha": "be8861736c0055839e9a4fcb27c44cca2d4b82f3",
  "task": "LNK-001",
  "test_summary": {
    "changed_files": [
      "packages/platform/src/cli/commands/links.ts",
      "packages/platform/src/cli/holo.ts",
      "packages/platform/src/web/share-state.ts",
      "packages/platform/tests/integration/links/list.test.ts"
    ],
    "risks": [
      "F-LNK-001-2 and U-LNK-001-1 remain coverage limits. Successful remote reads, malformed Cloudflare responses and network retry exhaustion were not exercised on this candidate. No production access, remote writes or deployment occurred.",
      "Worktree lint initially flagged a missing final newline in the ignored cycle-1 report. That report was preserved. Both lint commands passed on a clean export of the candidate containing all 15,552 tracked entries.",
      "The contract checker reported diagnostics outside its scope in hive/fleet-router.ts and queue/backend.ts. The full platform source typecheck passed.",
      "The mounted check tool was unavailable. Project checks ran directly, and the new commit awaits independent sprint review."
    ],
    "summary": "Implemented read-only holo links list for named non-production archives and local D1, including masked text and JSON, optional paths and figure metadata for LNK-002. Fixed F-LNK-001-1 by waiting for stdout completion before returning success. Both new slow-reader tests failed first with exit 0 from the CLI. Text stopped in row 875 and JSON at 65,536 bytes. Both now deliver all 1,500 links. F-LNK-001-2 was advisory. Retained real credential-failure tests and deferred the suggested fetch stubs under the real-dependency requirement. Commit hooks passed and the worktree is clean.",
    "tests": [
      {
        "command": "pnpm test:integration packages/platform/tests/integration/links/list.test.ts -t F-LNK-001-1",
        "output": "2 slow-reader tests passed after the fix.",
        "result": "pass"
      },
      {
        "command": "pnpm test:integration packages/platform/tests/integration/links/list.test.ts",
        "output": "11 passed on real local D1 and credential failure paths.",
        "result": "pass"
      },
      {
        "command": "node --experimental-strip-types --input-type=module -",
        "output": "Delayed Python reader matched redirected files byte for byte for 1,500 links. Text was 117,480 bytes and JSON with paths was 257,695 bytes.",
        "result": "pass"
      },
      {
        "command": "strace -f -e trace=connect bin/holo links list",
        "output": "Six invalid calls each exited 2 with zero IP connections.",
        "result": "pass"
      },
      {
        "command": "BUN_INSTALL=\"$(dirname \"$(dirname \"$(readlink -f \"$(command -v bun)\")\")\")\" pnpm test:integration tests/integration/sprint01-holo-install-path.test.ts",
        "output": "3 passed.",
        "result": "pass"
      },
      {
        "command": "pnpm test:cli packages/archive/tests/harness/cli-harness.test.ts packages/archive/tests/sprint-01/cli-list-clients.test.ts",
        "output": "5 passed in 2 files.",
        "result": "pass"
      },
      {
        "command": "pnpm test:unit --maxWorkers=1 --testTimeout=30000",
        "output": "811 passed, 31 skipped, 0 failed.",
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
        "output": "Exit 0. MCP and tools contract surface clean.",
        "result": "pass"
      },
      {
        "command": "pnpm exec tsgo --ignoreConfig --noEmit --strict --skipLibCheck --noUncheckedIndexedAccess --target esnext --module preserve --allowJs --allowImportingTsExtensions --types node,bun packages/platform/tests/integration/links/list.test.ts",
        "output": "Exit 0.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run lint",
        "output": "Exit 0 on the exported candidate. Checked 1,832 files with 739 warnings and 219 informational diagnostics.",
        "result": "pass"
      },
      {
        "command": "pnpm exec biome check . --diagnostic-level=error --max-diagnostics=5",
        "output": "Exit 0 on the exported candidate. Checked 1,832 files.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run fallow:boundaries",
        "output": "No boundary violations.",
        "result": "pass"
      },
      {
        "command": "pnpm exec biome check --error-on-warnings packages/platform/src/cli/holo.ts packages/platform/src/cli/commands/links.ts packages/platform/src/web/share-state.ts packages/platform/tests/integration/links/list.test.ts",
        "output": "All four changed files passed with warnings treated as errors.",
        "result": "pass"
      },
      {
        "command": "python3 scripts/check-kb-release-gates.py",
        "output": "Archive, web and monitor release gates matched.",
        "result": "pass"
      },
      {
        "command": "git diff --check 83b48fe19..HEAD",
        "output": "Exit 0. Only the four authorized files changed.",
        "result": "pass"
      }
    ]
  }
}
```
