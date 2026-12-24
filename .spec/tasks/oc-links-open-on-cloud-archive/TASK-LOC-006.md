# LOC-006 - Read the archive auth test's tool list without adding a type error

================================================================================
TASK: LOC-006 - Read the archive auth test's tool list without adding a type error
================================================================================

TASK_TYPE:  FIX
PRIORITY:   P0
POINTS:     1
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

> Proposed By: cloudflare-workers-planner
> Sprint: oc-links-open-on-cloud-archive
> Effort: 1 (One path expression in one test file, checked locally.)
> Covers: No use case directly. It fixes LOC-004, finding LOC-004-R2 (engineering-manager ruling q-01-03).

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

The archive auth test reads the same tools.json through a file path, so it no longer adds an error to the root type check, and it checks exactly what it checked before.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never change the fixture, the expected names, an assertion, a comment, or any line outside the permitted diff under ENGINEERING.
- Never bring in the task file from commit ceed60387. Do not cherry-pick or merge that commit.
- Never silence the error with a cast, a suppression comment or a configuration change.
- Never fix the two errors in promotion-gate.e2e.test.ts here, and never report the root type check as exit 0.
- Never deploy, never read or write a remote Cloudflare account, and never edit .github/workflows.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] Root tsc reports three errors before the change and only origin/main's two after it.
- [ ] The project's typecheck and lint, and Biome on the file, exit 0.
- [ ] door-auth.test.ts and door-search.test.ts pass in one run on local Wrangler.
- [ ] The commit's diff is the permitted diff and nothing else.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: LOC-004 is on main. Its door-auth.test.ts:31 passes a global URL to readFileSync. The test runs correctly, but root `tsc --noEmit` rejects the type with TS2769. `run typecheck` uses tsgo and does not report it.

Gap: AGENTS.md § Mandatory Verification Commands requires root tsc always. The second review of LOC-004 made the added error the blocking finding LOC-004-R2.

Expected exit code: root tsc still exits 2 when this task is done. origin/main 7aed5f898 already has two TS2345 errors, at packages/archive/tests/sprint-06/promotion-gate.e2e.test.ts lines 785 and 786. Those two are expected; no other error may remain.

Already written: the path-only change exists in commit ceed6038773e0d39195c8faf424acdc4d5c9691e. That commit also holds a task file written by its implementer, so it cannot land as it is. Carry over only its change to door-auth.test.ts.

Record:
- Ruling: q-01-03, engineering-manager, option 1: a separate, planner-written and independently reviewed repair.
- Finding: LOC-004-R2, on LOC-004 commit b759417c7d142cbe77af2ea4c7049bfa4899c149.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: The root type check reports nothing new [PRIMARY]
  GIVEN: the output of root tsc on origin/main 7aed5f898
  WHEN:  root tsc runs on this task's base commit and again on its own commit
  THEN:  the first run also reports TS2769 at door-auth.test.ts:31; the second equals origin/main's output, exit 2 with only the two TS2345 errors at promotion-gate.e2e.test.ts 785 and 786; typecheck, lint and Biome on the file exit 0

AC-2: The test checks what it checked before
  GIVEN: the same committed pre-split tools.json
  WHEN:  both door test files run together and the commit is compared with its base
  THEN:  both door-auth cases and the door-search case pass, and the diff is exactly the permitted diff

The TS2769 in the first run is the failing-first proof. The two door files already pass before the change.

--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/archive/tests/sprint-01/door-auth.test.ts (MODIFY)

writeProhibited:
- packages/archive/src/ — The archive's behavior is right and stays unchanged.
- packages/archive/tests/harness/ — The test harness and the pre-split capture stay as they are.
- packages/archive/tests/sprint-01/door-search.test.ts — It is the pattern to copy and has no type error.
- packages/archive/tests/sprint-06/promotion-gate.e2e.test.ts — Its two type errors were on origin/main before this sprint and belong to a separate task.
- tsconfig.json, package.json, pnpm-lock.yaml and biome.json — The checks stay as strict as they are.
- .spec/tasks/oc-links-open-on-cloud-archive/ — Completed task records and this file are not the implementer's to edit.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Resolve the path from the test file's own location with node:path and fileURLToPath, as door-search.test.ts does.
- Save the logs outside the worktree.
- Pass the commit hooks and commit the work.

Ask First:
- Any change to the permitted diff.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/archive/tests/sprint-01/door-auth.test.ts (MODIFY): readFileSync gets a file path instead of a URL

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/archive/tests/sprint-01/door-search.test.ts [PRIMARY PATTERN]
   - Lines: 31-33, 72, 83-85
   - Focus: The imports, HERE, and how the capture is read
2. packages/archive/tests/sprint-01/door-auth.test.ts
   - Lines: 20-32, 118-129
   - Focus: The line to change, and the name check that must not change

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- The two TS2345 errors in promotion-gate.e2e.test.ts
- Any change to the tool list, the capture, other tests or the compiler settings
- Editing LOC-004's completed record, or closing LOC-004-R2: the run does that after this lands and the integrated recheck passes

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Review the exact candidate commit against finding LOC-004-R2.

Must pass:
- Root tsc on the candidate names neither door-auth.test.ts nor door-search.test.ts, and its output equals origin/main's. Matching output alone does not close the finding: the paired test run must pass too.
- The diff is exactly the permitted diff: 5 lines added, 1 removed, one file. No task file is in it.
- typecheck, lint and Biome on the file exit 0, and both door test files pass in one run.

Should check:
- The report states the real root tsc exit code, 2, and names the two remaining errors.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Report one test_summary with summary, changed_files, tests (command, result, output) and risks. Obtain independent review of the exact commit. Product verification follows landing.

The permitted diff:

```diff
--- a/packages/archive/tests/sprint-01/door-auth.test.ts
+++ b/packages/archive/tests/sprint-01/door-auth.test.ts
@@ -18,6 +18,8 @@
  *    other client's row stays `null`, and a refused call adds no row.
  */
 import { readFileSync } from 'node:fs';
+import path from 'node:path';
+import { fileURLToPath } from 'node:url';
 import { describe, expect, it } from 'vitest';
 import { createLocalArchive, rawPost, startDoor } from '../harness/door-harness';
 import { d1Rows, holo } from '../harness/holo-cli';
@@ -27,8 +29,10 @@ const READ_TIMEOUT_MS = 240_000;
 
 const TOOLS_LIST_BODY = { jsonrpc: '2.0', id: 2, method: 'tools/list' } as const;
 
+const HERE = path.dirname(fileURLToPath(import.meta.url));
+
 const PRE_SPLIT_TOOLS = JSON.parse(
-  readFileSync(new URL('../harness/pre-split/tools.json', import.meta.url), 'utf8')
+  readFileSync(path.join(HERE, '..', 'harness', 'pre-split', 'tools.json'), 'utf8')
 ) as readonly { readonly name: string }[];
 
 /** The made-up bearer the scenarios refuse. It matches no client row. */
```

To carry it over, from the repository root:

```sh
git diff ceed6038773e0d39195c8faf424acdc4d5c9691e^ ceed6038773e0d39195c8faf424acdc4d5c9691e -- packages/archive/tests/sprint-01/door-auth.test.ts | git apply
```

If that commit is not available, make the permitted diff by hand. The file's sha256 is 68d378b1262d91f6df331780c56a22edb7cd88846159ea5983c6a8a7c4f0b337 before the change and 376ce0b8bf916ea626dd761c5f08a872e7ff70e1e0256a672c9494a3727fec59 after it.

Proof commands, from the repository root:
- corepack pnpm@9.15.4 tsc --noEmit
- corepack pnpm@9.15.4 run typecheck
- corepack pnpm@9.15.4 run lint
- corepack pnpm@9.15.4 exec biome check packages/archive/tests/sprint-01/door-auth.test.ts
- corepack pnpm@9.15.4 -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts tests/sprint-01/door-search.test.ts

Run the first command before the change and again on the commit. Keep each run's full output and its real exit code; a pipe hides the exit code. Compare the second output with origin/main's using cmp. origin/main's output is saved at /home/kamino/Projects/holocron/.kb-run-sprint/oc-links-open-on-cloud-archive/LOC-006/evidence/origin-main-tsc.log, sha256 b53b1b914050fe9a1ddceeb8ee109440c79c4d42b470769c18472df1cdd867ed. If that file is missing or its hash differs, make the output again: use git clone --shared outside every worktree, check out 7aed5f8985f81a7f9d11ec21fd371f52056d89fc, install with `corepack pnpm@9.15.4 install --offline --frozen-lockfile --ignore-scripts`, and run the first command there.

Both door files start the Worker on the one dev port in packages/archive/wrangler.jsonc. Run one archive test command at a time. If another run holds the port, wait for it; do not change the port. No Cloudflare login is needed.

If any other error remains, or a door test fails, report the task blocked with the output. Do not widen the change.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** None

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "guardrails": {
    "write_allowed": [
      "packages/archive/tests/sprint-01/door-auth.test.ts (MODIFY)"
    ],
    "write_prohibited": [
      "packages/archive/src/ (The archive's behavior is right and stays unchanged.)",
      "packages/archive/tests/harness/ (The test harness and the pre-split capture stay as they are.)",
      "packages/archive/tests/sprint-01/door-search.test.ts (It is the pattern to copy and has no type error.)",
      "packages/archive/tests/sprint-06/promotion-gate.e2e.test.ts (Its two type errors were on origin/main before this sprint and belong to a separate task.)",
      "tsconfig.json, package.json, pnpm-lock.yaml and biome.json (The checks stay as strict as they are.)",
      ".spec/tasks/oc-links-open-on-cloud-archive/ (Completed task records and this file are not the implementer's to edit.)"
    ]
  },
  "requirements": [
    {
      "description": "Root corepack pnpm@9.15.4 tsc --noEmit reports TS2769 at door-auth.test.ts:31 on this task's base commit and does not report it on this task's commit. The output on this task's commit equals the output on origin/main 7aed5f898: exit 2 with only the two TS2345 errors at packages/archive/tests/sprint-06/promotion-gate.e2e.test.ts lines 785 and 786. The project's typecheck and lint, and Biome on the changed file, exit 0.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "This task's commit differs from its base only by the permitted diff in door-auth.test.ts, so the UTF-8 read of the same pre-split tools.json, the expected names, every assertion and comment, and the authentication checks are unchanged. Both door-auth cases and the door-search case pass in one run on local Wrangler.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/archive/tests/sprint-01/door-auth.test.ts"
  ],
  "task_id": "LOC-006",
  "task_type": "FIX",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->

## Handoff

```json
{
  "commit_sha": "e231db3ea688b4a1c0c5b0afb81ea6a8eeb060ef",
  "task": "LOC-006",
  "test_summary": {
    "changed_files": [
      "packages/archive/tests/sprint-01/door-auth.test.ts"
    ],
    "risks": [
      "Plain root tsc still exits 2 for the two out-of-scope promotion-gate errors. The ignored inbox records can still affect lint in the dispatch worktree.",
      "Mounted check and handoff tools were unavailable. Checks ran directly. LOC-004-R2 remains open for independent review and the integrated recheck."
    ],
    "summary": "Applied only the published LOC-006 path change for LOC-004-R2. The UTF-8 fixture read, names, comments and assertions are unchanged. Fresh root tsc runs on base 17ebb861e and with the change stashed exited 2 with TS2769 at door-auth.test.ts:31 and two TS2345 errors. On the commit, only the two origin/main errors remain. Base lint initially failed on two ignored .kb-inbox JSON records. Unmodified lint passed in clean local clones of both revisions. Logs are in /home/kamino/Projects/holocron/.kb-run-sprint/oc-links-open-on-cloud-archive/LOC-006/evidence.",
    "tests": [
      {
        "command": "if corepack pnpm@9.15.4 tsc --noEmit > \"$evidence/tip-tsc.log\" 2>&1; then rc=0; else rc=$?; fi; test \"$rc\" = 2 && cmp \"$evidence/tip-tsc.log\" \"$evidence/origin-main-tsc.log\"",
        "output": "Root tsc exited 2. Only TS2345 at packages/archive/tests/sprint-06/promotion-gate.e2e.test.ts lines 785 and 786 remained. Neither door test had errors. cmp exited 0 against origin/main 7aed5f898.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run typecheck",
        "output": "tsgo --noEmit exited 0.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run lint",
        "output": "Exit 0 in a clean local clone of e231db3ea. Checked 1,837 files with 739 warnings and 219 informational diagnostics.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 exec biome check packages/archive/tests/sprint-01/door-auth.test.ts",
        "output": "Exit 0. One file checked. No fixes applied.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts tests/sprint-01/door-search.test.ts",
        "output": "Both auth cases and the search case passed together on local Wrangler and D1. 3 tests in 2 files passed in 31.58 seconds. Port 8791 was released.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run fallow:boundaries",
        "output": "Exit 0. No boundary violations. Fallow skipped three parent-relative entry points.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 exec vitest run --project unit --reporter=json --outputFile=\"$evidence/tip-unit.json\"",
        "output": "119 files, 819 passed, 31 pending, 0 failed.",
        "result": "pass"
      },
      {
        "command": "git diff HEAD^ HEAD | cmp \"$evidence/loc006-path-only.diff\" -",
        "output": "Exit 0. The commit matches the permitted diff and file checksum. One file changed, five additions and one deletion. All commit hooks passed.",
        "result": "pass"
      }
    ]
  }
}
```
