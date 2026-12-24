# LOC-004 - Make two archive tests expect the tools the archive really lists

================================================================================
TASK: LOC-004 - Make two archive tests expect the tools the archive really lists
================================================================================

TASK_TYPE:  FIX
PRIORITY:   P0
POINTS:     1
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

> Proposed By: cloudflare-workers-planner
> Sprint: oc-links-open-on-cloud-archive
> Effort: 1 (Two test files, a few assertions, checked locally.)
> Covers: No use case directly. LOC-001 requires the existing archive tests to pass and may not edit these two files, so it cannot complete until this lands (engineering-manager ruling q-01-01).

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

The two archive tests that fail on main pass again, and still fail when the archive's tool list is wrong.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never change product code or the tool catalog to make a test pass.
- Never delete an assertion without putting one in its place that catches a wrong tool list.
- Never weaken or remove an authentication check in door-auth.test.ts or a full-text search check in door-search.test.ts.
- Never write out a second copy of the 50 tool names; read the committed capture.
- Never deploy, and never read or write a remote Cloudflare account.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] DOOR-005 compares the listed names with the pre-split capture plus research_deliver.
- [ ] DOOR-011 checks that hybrid_search and search_vector are listed as working tools.
- [ ] Both files pass in one run.
- [ ] Each of the three wrong catalogs under ENGINEERING makes the named test fail.
- [ ] Only the two test files differ from the base commit.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: On main (4f87c99b3) door-auth.test.ts:120 expects exactly seven tools, and door-search.test.ts:335-336 expects hybrid_search and search_vector to be absent. Both were true in sprint 01. The archive now lists 50 tools: 14 working ones from src/door/catalog.ts and 36 retired or moved names from src/door/dispositions.ts. Both search tools are among the 14.

Gap: Nobody updated these two expectations when the catalog grew, so both files fail on main without any other change.

What already checks the list, so this task does not repeat it:
- tests/sprint-02/door-tool-answers.test.ts checks the 34 retired and 2 moved names on a local door. It does not check the working names or refuse an extra one.
- tests/sprint-02/door-surviving-tools.test.ts checks the 13 kept names and their schemas, but it needs the remote preview stack.
- tests/sprint-06/candidate-door.test.ts compares a preview Worker with catalog.ts and dispositions.ts. An expectation built from those same files cannot notice a row dropped from them.
- No local test checks the whole list.

The source to compare with: tests/harness/pre-split/tools.json holds the 49 names the device answered before the split. The door lists all 49 plus research_deliver, which it introduced. That makes 50, and the file is independent of the catalog under test.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: An admitted key is answered with the whole tool list [PRIMARY]
  GIVEN: a local archive and a key issued by the CLI
  WHEN:  the key asks the door for tools/list
  THEN:  the sorted names equal the sorted names of the pre-split capture plus research_deliver, so a missing, extra, renamed or repeated name fails DOOR-005

AC-2: The two other search tools are listed as working tools
  GIVEN: the read-only client DOOR-011 already uses
  WHEN:  it lists the tools
  THEN:  hybrid_search's inputSchema equals the capture's, search_vector's required inputs are exactly embedding and embeddingSpaceId, and a tool that is missing or listed only as a retired name fails DOOR-011

AC-3: Nothing else gets weaker
  GIVEN: the other checks in both files
  WHEN:  the change is compared with its base commit
  THEN:  every authentication and full-text search check is still there, both files pass in one run, and no other file changed

--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/archive/tests/sprint-01/door-auth.test.ts (MODIFY)
- packages/archive/tests/sprint-01/door-search.test.ts (MODIFY)

writeProhibited:
- packages/archive/src/ — The catalog is right as it ships; only the expectations are stale.
- packages/archive/tests/harness/ — The pre-split capture is the oracle these tests read, not something to regenerate.
- packages/archive/wrangler.jsonc — The dev port and bindings are shared by every archive test.
- packages/archive/tests/sprint-01/door018-reference-flow.e2e.test.ts — It runs only against the deployed preview Worker, which this run may not touch.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- In door-auth.test.ts, read the capture from the test file's own location, as door-search.test.ts does, and add research_deliver with a one-line comment saying why it is not in the capture.
- In door-search.test.ts, reuse schemaOf() and preSplitTool(); both are already in the file.
- Sort search_vector's required list before comparing it, and let a tool with no required list fail as a comparison, not as a thrown TypeError.
- Correct the comments that describe the old catalog: door-auth.test.ts:15-16 and door-search.test.ts:27-30 and 320-321.
- Give each new assertion a message, as the lines around it have.
- Pass the commit hooks and commit the work.

Ask First:
- Any change that seems to need a third file.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/archive/tests/sprint-01/door-auth.test.ts (MODIFY): DOOR-005 expects the capture's names plus research_deliver
- packages/archive/tests/sprint-01/door-search.test.ts (MODIFY): DOOR-011 expects hybrid_search and search_vector as working search tools

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/archive/tests/sprint-01/door-search.test.ts [PRIMARY PATTERN]
   - Lines: 70-85, 120-140, 320-337
   - Focus: How the capture is read, the two helpers to reuse, and the stale assertions
2. packages/archive/tests/sprint-01/door-auth.test.ts
   - Lines: 1-30, 107-128
   - Focus: The stale list and the authentication checks around it
3. packages/archive/tests/sprint-02/door-tool-answers.test.ts
   - Lines: 27-31, 68-108
   - Focus: Why the capture is the source, and why research_deliver is not in it
4. packages/archive/src/door/catalog.ts
   - Lines: 246-315
   - Focus: The search rows; search_vector lists embeddingSpaceId as required
5. packages/archive/src/door/dispositions.ts
   - Lines: 1-57, 110-130
   - Focus: A retired name is still listed, with an empty input schema, so a name check alone cannot tell it from a working tool

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- Changing which tools the archive lists, or their schemas
- door018-reference-flow.e2e.test.ts:59-67 and 448, which holds the same old list of seven but runs only against the deployed preview Worker
- LOC-001's files and its reader tests
- Calling hybrid_search or search_vector: they need Workers AI and Vectorize, and sprint-02 tests already cover their answers

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- The expected names come from the capture, not from catalog.ts, dispositions.ts or a written-out list.
- DOOR-011 tells a working search tool from a retired name that is still listed.
- The diff removes no authentication or full-text search check.
- The three wrong-catalog runs are in the report, each with the test that failed.

Should check:
- No comment in either file still says the door serves no tool or that the search tools are absent.
- Only the two test files changed.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Use test-first development with real dependencies. The failing run on the base commit is the starting proof; record it. Report one test_summary with summary, changed_files, tests (command, result, output) and risks. Obtain independent review of the exact commit. Product verification follows landing.

Proof commands, from the repository root:
- pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts tests/sprint-01/door-search.test.ts
- corepack pnpm@9.15.4 run typecheck
- corepack pnpm@9.15.4 run lint

Show that the repaired tests still catch a wrong list. Make each change below in a disposable copy outside the worktree, run the two files, and record which test failed:
- Remove the update_document row from catalog.ts: DOOR-005 fails.
- Add a row with a name the capture does not hold: DOOR-005 fails.
- Remove the hybrid_search row and list hybrid_search as retired in dispositions.ts: DOOR-011 fails while DOOR-005 passes.

Both files start the Worker on the one dev port in wrangler.jsonc, and the test harness stops a door an earlier run recorded there. Run one archive test command at a time. If another run holds the port, wait for it; do not change the port. No Cloudflare login is needed.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** None

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "guardrails": {
    "write_allowed": [
      "packages/archive/tests/sprint-01/door-auth.test.ts (MODIFY)",
      "packages/archive/tests/sprint-01/door-search.test.ts (MODIFY)"
    ],
    "write_prohibited": [
      "packages/archive/src/ (The catalog is right as it ships; only the expectations are stale.)",
      "packages/archive/tests/harness/ (The pre-split capture is the oracle these tests read, not something to regenerate.)",
      "packages/archive/wrangler.jsonc (The dev port and bindings are shared by every archive test.)",
      "packages/archive/tests/sprint-01/door018-reference-flow.e2e.test.ts (It runs only against the deployed preview Worker, which this run may not touch.)"
    ]
  },
  "requirements": [
    {
      "description": "DOOR-005 proves that a key the CLI issued is answered with the door's whole tool list: the names in tools/list equal, as a sorted list, the names in the committed pre-split capture plus research_deliver. A missing, extra, renamed or repeated name fails it, and the test holds no second written-out list.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "DOOR-011 proves that hybrid_search and search_vector are listed as working search tools beside search_fts: hybrid_search's inputSchema equals the pre-split capture's, and search_vector's required inputs are exactly embedding and embeddingSpaceId. A search tool that is missing, or listed only as a retired name, fails it.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "Every authentication check in door-auth.test.ts and every full-text search check in door-search.test.ts stays as strong as it was, both files pass in one run, and no file outside those two changes.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/archive/tests/sprint-01/door-auth.test.ts",
    "packages/archive/tests/sprint-01/door-search.test.ts"
  ],
  "task_id": "LOC-004",
  "task_type": "FIX",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->

## Handoff

```json
{
  "commit_sha": "b759417c7d142cbe77af2ea4c7049bfa4899c149",
  "task": "LOC-004",
  "test_summary": {
    "changed_files": [
      "packages/archive/tests/sprint-01/door-auth.test.ts",
      "packages/archive/tests/sprint-01/door-search.test.ts"
    ],
    "risks": [
      "Local verification covers tool listings. Remote services and vector execution were outside scope. No deployment or remote Cloudflare access occurred.",
      "Mounted check and handoff tools were unavailable. The project checks ran directly. Independent review of this commit remains with the sprint driver.",
      "The file guard blocked cleanup of protected test fixtures. Temporary copies and the mutation wrapper remain under /tmp/loc004.xBaBtBV2 ($out). All run-owned servers stopped."
    ],
    "summary": "On base 16be8ce9a the paired Wrangler run failed 2 of 3 tests. DOOR-005 expected seven names and received 50. DOOR-011 rejected hybrid_search. DOOR-005 now compares sorted names with the 49 captured names plus research_deliver. DOOR-011 compares the hybrid_search schema with the capture and checks the exact sorted required inputs for search_vector. Authentication and full-text search checks are unchanged. Four disposable copies of the candidate ran the paired tests with altered catalogs. Each check required exactly the intended failure. The first repository unit run reported STACK_TRACE_ERROR in the database binding and migration evidence tests under concurrent load. Both passed in the standalone full rerun without code or timeout changes.",
    "tests": [
      {
        "command": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts tests/sprint-01/door-search.test.ts",
        "output": "Local Wrangler and D1, 2 files and 3 tests passed in 51.15s.",
        "result": "pass"
      },
      {
        "command": "bash \"$out/check-catalog.sh\" missing",
        "output": "Removed update_document. Only DOOR-005-UNKNOWN-KEY failed, 49 names versus 50. Vitest exited 1 as expected. Wrapper exited 0.",
        "result": "pass"
      },
      {
        "command": "bash \"$out/check-catalog.sh\" extra",
        "output": "Added unexpected_document. Only DOOR-005-UNKNOWN-KEY failed, 51 names versus 50. Vitest exited 1 as expected. Wrapper exited 0.",
        "result": "pass"
      },
      {
        "command": "bash \"$out/check-catalog.sh\" retired",
        "output": "Listed hybrid_search as retired. DOOR-005 passed. Only DOOR-011-SEARCH-HIT failed on the empty input schema. Vitest exited 1 as expected. Wrapper exited 0.",
        "result": "pass"
      },
      {
        "command": "bash \"$out/check-catalog.sh\" vector",
        "output": "Listed search_vector as retired. DOOR-005 passed. Only DOOR-011-SEARCH-HIT failed comparing undefined with the two required inputs. Vitest exited 1 as expected. Wrapper exited 0.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth-refusal.test.ts tests/sprint-01/door-admission.test.ts -t 'DOOR-005-REVOKED-REFUSAL|DOOR-006-TOOLS-LIST-STABLE'",
        "output": "2 selected tests passed, 2 filtered out.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts",
        "output": "3 files, 3 tests passed.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec vitest run tests/sprint-04/search-recall-fusion.test.ts",
        "output": "27 tests passed.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run typecheck",
        "output": "tsgo --noEmit exited 0.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run lint",
        "output": "Exit 0. Checked 1833 files, 739 warnings and 219 informational diagnostics.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 exec biome check packages/archive/tests/sprint-01/door-auth.test.ts packages/archive/tests/sprint-01/door-search.test.ts",
        "output": "Checked 2 files, no diagnostics or fixes.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run fallow:boundaries",
        "output": "Exit 0. No issues found. Fallow skipped 3 out-of-root entry points.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 exec vitest run --project unit --reporter=json --outputFile=node_modules/.cache/ship-commander/unit.json",
        "output": "118 files, 811 passed, 31 pending, 0 failed. Exit 0.",
        "result": "pass"
      },
      {
        "command": "git diff --check 16be8ce9a HEAD && git diff --name-only 16be8ce9a HEAD",
        "output": "Exit 0. Only the two approved test files changed. Commit hooks passed and the worktree is clean.",
        "result": "pass"
      }
    ]
  }
}
```
